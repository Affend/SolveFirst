"""The errors of an AI call, the same for every provider (Gemini or an OpenAI-compatible endpoint).

Each carries the HTTP status and message our API returns. The provider modules pass a message
that names the provider, for example "Gemini quota exceeded."
"""


class AIError(Exception):
    """The AI call failed. Carries the HTTP status and message our API should return."""

    status_code = 502
    message = "The AI model returned an unexpected response. Please try again."

    def __init__(self, message: str | None = None):
        if message:
            self.message = message  # replace the default text with a more specific one
        super().__init__(self.message)


class AIQuotaError(AIError):
    status_code = 429
    message = "The AI model's quota is used up. Wait a minute and try again."


class AITimeoutError(AIError):
    status_code = 504
    message = "The AI model took too long to respond. Please try again."


class AIBusyError(AIError):
    status_code = 503
    message = "The AI model is overloaded right now. Try again in a minute."


class AIAuthError(AIError):
    status_code = 502
    message = "The AI provider rejected the API key."
