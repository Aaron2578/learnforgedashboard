import { Bell, Upload } from "lucide-react";

/**
 * Extracted notification bell + popover for TrainerPortal upload alerts.
 */
export default function TrainerNotificationMenu({
  notificationRef,
  open,
  onToggle,
  notifications = [],
  unreadCount = 0,
  onMarkAllRead,
  onOpenStudentUploadView,
}) {
  return (
    <div className="notification-wrap" ref={notificationRef}>
      <button
        className="icon-button notification-button"
        type="button"
        aria-label={`Student upload notifications${unreadCount ? `, ${unreadCount} unread` : ""}`}
        aria-expanded={open}
        onClick={onToggle}
        title="Student assignment upload notifications"
      >
        <Bell size={16} />
        {unreadCount > 0 && <span className="notification-dot" />}
      </button>
      {open && (
        <div className="notification-popover">
          <div className="popover-heading">
            <strong>Student Upload Alerts</strong>
            <button
              type="button"
              onClick={onMarkAllRead}
              disabled={!unreadCount}
            >
              Mark all read
            </button>
          </div>
          {notifications.map((item) => (
            <div
              key={item.id}
              className={`notification-item ${item.read ? "read" : ""}`}
              style={{ cursor: "pointer" }}
              onClick={() => onOpenStudentUploadView(item.id)}
            >
              <span className="notification-symbol"><Upload size={14} /></span>
              <span>
                <strong>{item.title}</strong>
                <span>{item.body}</span>
                <small>{item.time} · Click to open Student Upload</small>
              </span>
              {!item.read && <i className="unread-dot" />}
            </div>
          ))}
          {!notifications.length && (
            <div className="empty-state">No student assignment uploads yet.</div>
          )}
          <div style={{ paddingTop: "10px", marginTop: "8px", borderTop: "1px solid var(--line)", display: "flex", justifyContent: "flex-end" }}>
            <button
              type="button"
              className="text-link"
              style={{ fontSize: "12px", fontWeight: 700 }}
              onClick={() => onOpenStudentUploadView(null)}
            >
              Open Student Upload Tab →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
