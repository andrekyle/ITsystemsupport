/** Safe guidance for upstream AI failures; never expose provider response text. */
export function qualificationAiFailure(status: number, code = ""): string {
  if (status === 401) return "The AI service rejected the server's API credentials (401). Ask your administrator to check or replace the server's OpenAI API key, then try again. Retrying before the credentials are fixed will not help.";
  if (status === 403) return "The AI service denied this server access (403). Ask your administrator to check the OpenAI project's permissions and model access, then try again.";
  if (status === 429 && code === "insufficient_quota") return "The AI account has no available quota or has reached its spending limit (429). Ask your administrator to check the OpenAI project's billing, credits and spending limits, then try again.";
  if (status === 429) return "The AI service has reached a request or usage limit (429). Wait a minute and try again. If this continues, ask your administrator to check the AI account's usage limits and billing.";
  if (status === 404) return "The selected AI model could not be found or is unavailable to this project (404). Choose another supported content model in settings, or ask your administrator to check model access, then read the pack again.";
  if (status === 408 || status === 504) return "The AI service did not finish reading the pack in time. Try again. If this repeats, upload a smaller qualification subfolder.";
  if (status >= 500) return `The AI service encountered a server error (${status}). Wait a few minutes and try again. If this continues, contact your administrator.`;
  if (status === 400 || status === 422) return `The AI service could not accept the pack-reading request (${status}). Ask your administrator to check the selected model and qualification-pack reader configuration, then try again.`;
  return `The AI service could not complete the pack-reading request (${status}). Try again. If this continues, share this error code with your administrator.`;
}
