import { AUDIT_ACTIONS } from '../../constants/auditActions.js';
import { ResendEmailProvider } from '../../integrations/email/resend.provider.js';
import { Notification } from '../../models/Notification.js';
import { NotificationPreference } from '../../models/NotificationPreference.js';
import { Reminder } from '../../models/Reminder.js';
import { User } from '../../models/User.js';
import { ApiError } from '../../utils/ApiError.js';
import { parsePagination } from '../../utils/pagination.js';
import { auditService } from '../audit.service.js';

const resendProvider = new ResendEmailProvider();

let notificationEmailProviderOverride = null;

export function setNotificationEmailProviderOverride(mockProvider) {
  notificationEmailProviderOverride = mockProvider;
}

export function resetNotificationEmailProviderOverride() {
  notificationEmailProviderOverride = null;
}

function isInsideQuietHours(quietHours, now = new Date()) {
  if (!quietHours?.enabled) return false;
  const start = Number(quietHours.startHourUtc ?? 22);
  const end = Number(quietHours.endHourUtc ?? 6);
  const h = now.getUTCHours();
  if (start === end) return false;
  if (start > end) {
    return h >= start || h < end;
  }
  return h >= start && h < end;
}

class NotificationService {
  async getPreferences({ companyId, userId }) {
    let pref = await NotificationPreference.findOne({ companyId, userId }).exec();
    if (!pref) {
      pref = await NotificationPreference.create({ companyId, userId });
    }
    return pref;
  }

  async updatePreferences({ companyId, userId, payload }) {
    const pref = await NotificationPreference.findOneAndUpdate(
      { companyId, userId },
      { $set: payload },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    ).exec();
    return pref;
  }

  async createNotification({
    companyId,
    userId,
    category,
    priority = 'NORMAL',
    title,
    message,
    channel = 'IN_APP',
    relatedEntityType = '',
    relatedEntityId = '',
    dedupKey = '',
    now = new Date(),
    actorId = null
  }) {
    const pref = await this.getPreferences({ companyId, userId });

    if (pref.mutedCategories?.includes(category) && priority !== 'CRITICAL') {
      return { skipped: true, reason: 'muted_category', notification: null };
    }

    const windowMinutes = Number(pref.dedupWindowMinutes ?? 60);
    if (dedupKey && windowMinutes > 0) {
      const since = new Date(now.getTime() - windowMinutes * 60 * 1000);
      const existing = await Notification.findOne({
        companyId,
        userId,
        dedupKey,
        createdAt: { $gte: since }
      }).exec();
      if (existing) {
        return { skipped: true, reason: 'deduplicated', notification: existing };
      }
    }

    const inQuietHours = priority !== 'CRITICAL' && isInsideQuietHours(pref.quietHours, now);
    let deliveryStatus = inQuietHours ? 'DEFERRED_QUIET_HOURS' : 'DELIVERED';

    if (channel === 'EMAIL' && !inQuietHours) {
      const user = await User.findById(userId).select('email name').exec();
      if (user?.email) {
        const provider = notificationEmailProviderOverride || resendProvider;
        const emailResult = await provider.sendEmail({
          to: user.email,
          subject: title,
          text: message,
          html: `<p>${message}</p>`
        });
        if (!emailResult?.sent) {
          deliveryStatus = emailResult?.status === 'pending_integration' ? 'PENDING_PROVIDER' : 'FAILED';
        }
      } else {
        deliveryStatus = 'FAILED';
      }
    }

    const notification = await Notification.create({
      companyId,
      userId,
      category,
      priority,
      title,
      message,
      channel,
      relatedEntityType,
      relatedEntityId: relatedEntityId ? String(relatedEntityId) : '',
      dedupKey,
      deliveryStatus
    });

    await auditService.record({
      companyId,
      userId: actorId || userId,
      action: AUDIT_ACTIONS.NOTIFICATION_CREATED,
      resourceType: 'Notification',
      resourceId: notification._id,
      metadata: {
        category,
        priority,
        channel,
        deliveryStatus,
        relatedEntityType,
        relatedEntityId: relatedEntityId ? String(relatedEntityId) : ''
      }
    });

    return { skipped: false, reason: null, notification };
  }

  async listNotifications({ companyId, userId, query = {} }) {
    const { page, limit, skip } = parsePagination(query);
    const filter = { companyId, userId };
    if (query.isRead !== undefined) {
      filter.isRead = String(query.isRead) === 'true';
    }
    if (query.category) filter.category = query.category;
    if (query.priority) filter.priority = query.priority;

    const [items, total, unreadCount] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      Notification.countDocuments(filter),
      Notification.countDocuments({ companyId, userId, isRead: false })
    ]);

    return {
      items,
      unreadCount,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit) || 1
      }
    };
  }

  async markRead({ companyId, userId, notificationId }) {
    const doc = await Notification.findOne({ _id: notificationId, companyId, userId }).exec();
    if (!doc) {
      throw ApiError.notFound('Notification not found', 'NOTIFICATION_NOT_FOUND');
    }
    if (!doc.isRead) {
      doc.isRead = true;
      doc.readAt = new Date();
      await doc.save();
    }
    return doc;
  }

  async markAllRead({ companyId, userId }) {
    const res = await Notification.updateMany(
      { companyId, userId, isRead: false },
      { $set: { isRead: true, readAt: new Date() } }
    ).exec();
    return { updatedCount: res.modifiedCount || 0 };
  }

  async listReminders({ companyId, userId, query = {} }) {
    const { page, limit, skip } = parsePagination(query);
    const filter = { companyId, userId };
    if (query.status) filter.status = query.status;
    if (query.reminderType) filter.reminderType = query.reminderType;

    const [items, total] = await Promise.all([
      Reminder.find(filter).sort({ dueAt: 1, createdAt: -1 }).skip(skip).limit(limit).exec(),
      Reminder.countDocuments(filter)
    ]);

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit) || 1
      }
    };
  }

  async createReminder({ companyId, userId, payload, actorId = null, requestMeta = {} }) {
    const targetUserId = payload.userId || userId;
    if (payload.dedupKey) {
      const existing = await Reminder.findOne({
        companyId,
        userId: targetUserId,
        dedupKey: payload.dedupKey,
        status: 'PENDING'
      }).exec();
      if (existing) {
        return existing;
      }
    }

    const reminder = await Reminder.create({
      companyId,
      userId: targetUserId,
      reminderType: payload.reminderType || 'GENERAL_FOLLOW_UP',
      title: payload.title,
      notes: payload.notes || '',
      dueAt: new Date(payload.dueAt),
      relatedEntityType: payload.relatedEntityType || '',
      relatedEntityId: payload.relatedEntityId ? String(payload.relatedEntityId) : '',
      dedupKey: payload.dedupKey || ''
    });

    await auditService.record({
      companyId,
      userId: actorId || userId,
      action: AUDIT_ACTIONS.REMINDER_CREATED,
      resourceType: 'Reminder',
      resourceId: reminder._id,
      metadata: {
        ...requestMeta,
        reminderType: reminder.reminderType,
        dueAt: reminder.dueAt
      }
    });

    return reminder;
  }

  async completeReminder({ companyId, userId, reminderId, requestMeta = {} }) {
    const reminder = await Reminder.findOne({ _id: reminderId, companyId }).exec();
    if (!reminder) {
      throw ApiError.notFound('Reminder not found', 'REMINDER_NOT_FOUND');
    }
    if (reminder.status === 'COMPLETED') {
      return reminder;
    }

    reminder.status = 'COMPLETED';
    reminder.completedAt = new Date();
    reminder.completedBy = userId;
    await reminder.save();

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.REMINDER_COMPLETED,
      resourceType: 'Reminder',
      resourceId: reminder._id,
      metadata: { ...requestMeta }
    });

    return reminder;
  }
}

export const notificationService = new NotificationService();
