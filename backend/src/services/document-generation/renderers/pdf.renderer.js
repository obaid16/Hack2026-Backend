import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { env } from '../../../config/environment.js';
import { logger } from '../../../config/logger.js';
import { ApiError } from '../../../utils/ApiError.js';

let browserInstance = null;
let browserLaunchPromise = null;
let rendererOverride = null;
let activeRenders = 0;
const renderWaitQueue = [];

async function acquireRenderSlot() {
  const limit = env.PDF_MAX_CONCURRENCY || 3;
  if (activeRenders < limit) {
    activeRenders += 1;
    return;
  }
  await new Promise((resolve) => renderWaitQueue.push(resolve));
  activeRenders += 1;
}

function releaseRenderSlot() {
  activeRenders = Math.max(0, activeRenders - 1);
  const next = renderWaitQueue.shift();
  if (next) next();
}

function resolveExecutablePath() {
  if (env.PDF_BROWSER_EXECUTABLE_PATH) {
    if (fs.existsSync(env.PDF_BROWSER_EXECUTABLE_PATH)) {
      return env.PDF_BROWSER_EXECUTABLE_PATH;
    }
    logger.warn(
      { configuredPath: env.PDF_BROWSER_EXECUTABLE_PATH },
      'Configured PDF_BROWSER_EXECUTABLE_PATH does not exist; falling back to auto-discovery'
    );
  }

  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser'
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  try {
    const playwrightBundled = chromium.executablePath();
    if (playwrightBundled && fs.existsSync(playwrightBundled)) {
      return playwrightBundled;
    }
  } catch {
    // Playwright executable path resolution unavailable
  }

  return null;
}

function classifyPdfRendererError(err) {
  if (err instanceof ApiError) {
    return err;
  }

  const rawMsg = String(err?.message || 'PDF rendering failed');
  const lower = rawMsg.toLowerCase();

  if (
    lower.includes('executable doesn\'t exist') ||
    lower.includes('failed to launch') ||
    lower.includes('shared libraries') ||
    lower.includes('error while loading') ||
    lower.includes('enoent')
  ) {
    return new ApiError(
      503,
      'PDF rendering service is temporarily unavailable: Chromium browser runtime is missing or failed to start',
      'PDF_RENDERER_UNAVAILABLE'
    );
  }

  if (err?.name === 'TimeoutError' || lower.includes('timed out') || lower.includes('timeout')) {
    return new ApiError(
      504,
      'PDF rendering timed out while generating the document',
      'PDF_RENDER_TIMEOUT'
    );
  }

  const sanitizedSummary = rawMsg
    .replace(/[A-Za-z]:\\[^\s'"]+|\/(?:opt|usr|home|var|tmp|app|etc)\/[^\s'"]+/g, '[path]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);

  return new ApiError(
    500,
    sanitizedSummary ? `PDF rendering failed: ${sanitizedSummary}` : 'PDF rendering failed',
    'PDF_RENDER_FAILED'
  );
}

async function getBrowser() {
  if (browserInstance && browserInstance.isConnected()) {
    return browserInstance;
  }

  if (!browserLaunchPromise) {
    browserLaunchPromise = (async () => {
      const executablePath = resolveExecutablePath();
      if (!executablePath) {
        throw new ApiError(
          503,
          'PDF rendering service is temporarily unavailable: Chromium browser executable is not installed on this runtime',
          'PDF_RENDERER_UNAVAILABLE'
        );
      }

      const launched = await chromium.launch({
        headless: true,
        executablePath,
        timeout: env.PDF_RENDER_TIMEOUT_MS,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
      });
      launched.once('disconnected', () => {
        if (browserInstance === launched) {
          browserInstance = null;
        }
      });
      browserInstance = launched;
      return launched;
    })().finally(() => {
      browserLaunchPromise = null;
    });
  }

  return browserLaunchPromise;
}

class PlaywrightPdfRenderer {
  async renderHtmlToPdf({ html, documentNumber = '', footerText = '' }) {
    await acquireRenderSlot();
    let browser;
    let context;
    try {
      browser = await getBrowser();
      context = await browser.newContext({ javaScriptEnabled: false });
      const page = await context.newPage();

      // Block external network requests inside headless renderer for SSRF safety
      await page.route('**/*', (route) => {
        const url = route.request().url();
        if (url === 'about:blank' || url.startsWith('data:')) {
          return route.continue();
        }
        return route.abort();
      });

      await page.setContent(html, {
        waitUntil: 'load',
        timeout: env.PDF_RENDER_TIMEOUT_MS
      });

      const safeFooter = String(footerText || 'ExportMate AI')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      const safeNum = String(documentNumber || '')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

      const pdfBuffer = await page.pdf({
        format: 'A4',
        printBackground: true,
        displayHeaderFooter: true,
        headerTemplate: '<div></div>',
        footerTemplate: `
          <div style="width:100%;font-size:8px;color:#6b7280;padding:0 14mm;display:flex;justify-content:space-between;font-family:Arial,sans-serif;">
            <span>${safeFooter}</span>
            <span>${safeNum ? `${safeNum} | ` : ''}Page <span class="pageNumber"></span> of <span class="totalPages"></span></span>
          </div>`,
        margin: {
          top: '14mm',
          bottom: '16mm',
          left: '10mm',
          right: '10mm'
        },
        timeout: env.PDF_RENDER_TIMEOUT_MS
      });

      return Buffer.from(pdfBuffer);
    } catch (err) {
      logger.error(
        {
          documentNumber,
          errCode: err?.code || null,
          errMessage: err?.message || 'PDF rendering failed'
        },
        'PDF renderer failed during HTML-to-PDF generation'
      );
      throw classifyPdfRendererError(err);
    } finally {
      if (context) {
        await context.close().catch(() => {});
      }
      releaseRenderSlot();
    }
  }
}

const defaultRenderer = new PlaywrightPdfRenderer();

export function getPdfRenderer() {
  return rendererOverride || defaultRenderer;
}

export function setPdfRendererOverride(mockRenderer) {
  rendererOverride = mockRenderer;
}

export function resetPdfRendererOverride() {
  rendererOverride = null;
}

export async function shutdownPdfRenderer() {
  if (browserInstance) {
    await browserInstance.close().catch(() => {});
    browserInstance = null;
  }
}
