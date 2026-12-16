import { Schema, model, models } from "mongoose";

const NotificationSchema = new Schema(
  {
    recipientId: {
      type: Schema.Types.ObjectId,
      ref: "UserAuth",
      required: true,
      index: true,
    },
    senderId: {
      type: Schema.Types.ObjectId,
      ref: "UserAuth",
      default: null,
    },
    type: {
      type: String,
      enum: [
        "project_comment",
        "project_updated",
        /* A year's GPB was approved or disapproved. Recipients are role-based
           (see GPB_STATUS_NOTIFY_ROLES in lib/notifications.js) and the bell
           deep-links through metadata.year, since a GPB is not a Project. */
        "gpb_status_updated",
        /* An event was cancelled, completed or reinstated. Recipients are
           role-based (EVENT_STATUS_NOTIFY_ROLES in lib/notifications.js) and the
           bell deep-links through metadata.event_id, because an event is not a
           Project. */
        "event_status_updated",
        /* A student submitted Special Categories for validation (to the VPAA),
           and the VPAA approved or rejected them (to the student). The bell
           deep-links through metadata.link. */
        "special_category_submitted",
        "special_category_reviewed",
        "profile_missing_fields",
        "password_not_changed",
      ],
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
    projectId: {
      type: Schema.Types.ObjectId,
      ref: "Project",
      default: null,
      index: true,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
    isRead: {
      type: Boolean,
      default: false,
      index: true,
    },
    readAt: {
      type: Date,
      default: null,
    },
 
    deliveredAt: {
      type: Date,
      default: null,
    },

    socketSentAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);


NotificationSchema.index({ recipientId: 1, isRead: 1, createdAt: -1 });
NotificationSchema.index({ type: 1, createdAt: -1 });

export default models.Notification || model("Notification", NotificationSchema);