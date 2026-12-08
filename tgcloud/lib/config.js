// Serverless has no environment variables, so configuration lives in code.
// These are the DEVELOPMENT values; replace them before a production deploy.

// Id of the chat that receives forwarded materials (for example -1001234567890).
export const TARGET_CHAT_ID = -1002421282370;

// Forum topic id, or null when the target chat is not a forum.
export const TARGET_THREAD_ID = 2;

// Forum topic for the scheduled duty digest. null disables the task.
export const TARGET_THREAD_SCHEDULE_ID = null;

// User ids allowed to forward materials. Empty means everyone.
export const ALLOWED_USER_IDS = [];
