import { RESOLVED_FINDING_STATUSES } from '../../constants/validations.js';
import { escapeHtml, renderBaseA4Layout } from '../document-generation/templates/baseLayout.js';

export function buildJsonValidationReport({ run, findings, company }) {
  const unresolvedFindings = findings.filter((f) => !RESOLVED_FINDING_STATUSES.has(f.status));
  const acceptedDifferences = findings.filter((f) => f.status === 'ACCEPTED_DIFFERENCE');
  const waivedFindings = findings.filter((f) => f.status === 'WAIVED');
  const correctedFindings = findings.filter((f) => f.status === 'CORRECTED');
  const rejectedFindings = findings.filter((f) => f.status === 'REJECTED');

  const bySeverity = {
    CRITICAL: findings.filter((f) => f.severity === 'CRITICAL'),
    HIGH: findings.filter((f) => f.severity === 'HIGH'),
    MEDIUM: findings.filter((f) => f.severity === 'MEDIUM'),
    LOW: findings.filter((f) => f.severity === 'LOW'),
    INFO: findings.filter((f) => f.severity === 'INFO'),
    REVIEW_REQUIRED: findings.filter((f) => f.severity === 'REVIEW_REQUIRED')
  };

  const activeBlockingCount = unresolvedFindings.filter((f) => f.blocking).length;

  return {
    reportTitle: `Cross-Document Validation Report — ${run.validationNumber}`,
    complianceDisclaimer:
      'INFORMATIONAL CONSISTENCY REPORT ONLY: This report validates data consistency across internal records and documents. It does not guarantee customs clearance, legal compliance, or official regulatory acceptance.',
    validationNumber: run.validationNumber,
    validationProfile: run.validationProfile,
    ruleSetVersion: run.ruleSetVersion,
    status: run.status,
    overallResult: run.overallResult,
    isStale: Boolean(run.isStale),
    staleReason: run.staleReason || '',
    blockingStatus: {
      hasBlockingIssues: activeBlockingCount > 0,
      activeBlockingCount,
      initialBlockingCount: run.blockingIssueCount || 0
    },
    company: {
      companyId: String(company._id),
      companyName: company.companyName
    },
    sourceEntity: {
      entityType: run.sourceEntityType,
      entityId: String(run.sourceEntityId)
    },
    sourceDocuments: run.sourceDocumentVersions || [],
    checksSummary: {
      totalChecks: run.totalChecks,
      passedChecks: run.passedChecks,
      failedChecks: run.failedChecks,
      warningChecks: run.warningChecks,
      unresolvedCount: unresolvedFindings.length,
      acceptedDifferencesCount: acceptedDifferences.length,
      waivedCount: waivedFindings.length,
      correctedCount: correctedFindings.length,
      rejectedCount: rejectedFindings.length
    },
    findingsBySeverity: bySeverity,
    unresolvedFindings,
    resolvedAndAccepted: {
      acceptedDifferences,
      waivedFindings,
      correctedFindings,
      rejectedFindings
    },
    requestedBy: run.requestedBy ? String(run.requestedBy) : null,
    startedAt: run.startedAt,
    completedAt: run.completedAt,
    generatedReportAt: new Date().toISOString()
  };
}

export function renderHtmlValidationReport(reportData) {
  const sevBadgeColor = (sev) => {
    if (sev === 'CRITICAL') return '#991B1B';
    if (sev === 'HIGH') return '#B45309';
    if (sev === 'MEDIUM') return '#1D4ED8';
    if (sev === 'REVIEW_REQUIRED') return '#6D28D9';
    return '#475569';
  };

  const rowsHtml = [
    ...reportData.findingsBySeverity.CRITICAL,
    ...reportData.findingsBySeverity.HIGH,
    ...reportData.findingsBySeverity.MEDIUM,
    ...reportData.findingsBySeverity.REVIEW_REQUIRED,
    ...reportData.findingsBySeverity.LOW,
    ...reportData.findingsBySeverity.INFO
  ]
    .map(
      (f, i) => `
      <tr>
        <td style="text-align:center;">${i + 1}</td>
        <td><span style="display:inline-block;padding:2px 6px;border-radius:3px;color:#fff;font-size:8pt;font-weight:bold;background:${sevBadgeColor(f.severity)};">${escapeHtml(f.severity)}</span></td>
        <td><strong>${escapeHtml(f.fieldLabel)}</strong><br/><span class="muted">${escapeHtml(f.ruleId)} v${escapeHtml(f.ruleVersion)} (${escapeHtml(f.comparisonPair)})</span></td>
        <td>${escapeHtml(f.valueA ?? '—')}<br/><span class="muted">${escapeHtml(f.sourceA?.label || '')}</span></td>
        <td>${escapeHtml(f.valueB ?? '—')}<br/><span class="muted">${escapeHtml(f.sourceB?.label || '')}</span></td>
        <td><strong>${escapeHtml(f.status)}</strong>${f.resolutionReason ? `<br/><span class="muted">${escapeHtml(f.resolutionReason)}</span>` : ''}</td>
        <td>${escapeHtml(f.explanation)}</td>
      </tr>`
    )
    .join('');

  const bodyHtml = `
    <div style="background:#FEF3C7;border:1px solid #D97706;padding:8px 10px;border-radius:4px;margin-bottom:12px;font-size:8.5pt;color:#92400E;">
      <strong>NOTICE:</strong> ${escapeHtml(reportData.complianceDisclaimer)}
    </div>

    <div class="grid-2">
      <div class="panel">
        <div class="panel-title">Validation Summary</div>
        <p><strong>Profile:</strong> ${escapeHtml(reportData.validationProfile)}</p>
        <p><strong>Overall Result:</strong> ${escapeHtml(reportData.overallResult)}</p>
        <p><strong>Blocking Issues Active:</strong> ${reportData.blockingStatus.activeBlockingCount}</p>
        <p><strong>Stale Status:</strong> ${reportData.isStale ? `STALE (${escapeHtml(reportData.staleReason)})` : 'Current'}</p>
      </div>
      <div class="panel">
        <div class="panel-title">Check Statistics</div>
        <p><strong>Total Checks:</strong> ${reportData.checksSummary.totalChecks}</p>
        <p><strong>Passed:</strong> ${reportData.checksSummary.passedChecks} | <strong>Unresolved:</strong> ${reportData.checksSummary.unresolvedCount}</p>
        <p><strong>Accepted Differences:</strong> ${reportData.checksSummary.acceptedDifferencesCount} | <strong>Waived:</strong> ${reportData.checksSummary.waivedCount}</p>
        <p><strong>RuleSet Version:</strong> ${escapeHtml(reportData.ruleSetVersion)}</p>
      </div>
    </div>

    <div class="section-heading">Participating Source Documents & Versions</div>
    <table>
      <thead>
        <tr><th>Kind</th><th>Document / Record Number</th><th>Version</th><th>Approval Status</th></tr>
      </thead>
      <tbody>
        ${(reportData.sourceDocuments || [])
          .map(
            (s) => `
          <tr>
            <td>${escapeHtml(s.sourceKind)}</td>
            <td>${escapeHtml(s.documentNumber || s.entityId)}</td>
            <td>v${escapeHtml(s.versionNumber || 1)}</td>
            <td>${escapeHtml(s.approvalStatus)}</td>
          </tr>`
          )
          .join('') || '<tr><td colspan="4" class="muted">No source documents linked</td></tr>'}
      </tbody>
    </table>

    <div class="section-heading">Discrepancies & Findings</div>
    <table>
      <thead>
        <tr>
          <th style="width:4%;">#</th>
          <th style="width:11%;">Severity</th>
          <th style="width:17%;">Rule & Field</th>
          <th style="width:16%;">Source A</th>
          <th style="width:16%;">Source B</th>
          <th style="width:13%;">Status / Resolution</th>
          <th style="width:23%;">Explanation</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml || '<tr><td colspan="7" style="text-align:center;" class="muted">No discrepancies detected — all executed checks passed.</td></tr>'}
      </tbody>
    </table>
  `;

  return renderBaseA4Layout({
    documentTitle: 'CROSS-DOCUMENT VALIDATION REPORT',
    documentNumber: reportData.validationNumber,
    generationVersion: 1,
    branding: {
      companyName: reportData.company.companyName,
      footerText: `${reportData.company.companyName} — Validation Report ${reportData.validationNumber}`
    },
    bodyHtml
  });
}
