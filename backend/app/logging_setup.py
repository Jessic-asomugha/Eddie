import logging
import os
import sys

LOGGER_NAME = "eddie"
MAX_PROVIDER_MESSAGE_CHARS = 500

REQUIRED_SETTINGS = ("JWT_SECRET", "GEMINI_API_KEY", "GROQ_API_KEY", "JSEARCH_API_KEY")
OPTIONAL_SETTINGS = ("DATABASE_URL", "CORS_ORIGINS", "GITHUB_TOKEN")
PUBLIC_SETTINGS = ("GEMINI_MODEL", "GROQ_MODEL", "JSEARCH_BASE_URL", "JSEARCH_COUNTRY")


def get_logger(name: str = "") -> logging.Logger:
    return logging.getLogger(f"{LOGGER_NAME}.{name}" if name else LOGGER_NAME)


def configure_logging() -> logging.Logger:
    # Windows consoles cannot show every character (for example "₦"); replace
    # them instead of letting a log line fail.
    reconfigure = getattr(sys.stderr, "reconfigure", None)
    if reconfigure is not None:
        try:
            reconfigure(errors="backslashreplace")
        except (ValueError, OSError):
            pass
    logger = logging.getLogger(LOGGER_NAME)
    if not any(getattr(handler, "_eddie", False) for handler in logger.handlers):
        handler = logging.StreamHandler(sys.stderr)
        handler._eddie = True
        handler.setFormatter(
            logging.Formatter("%(asctime)s %(levelname)-7s %(name)s: %(message)s")
        )
        logger.addHandler(handler)
    logger.setLevel(os.getenv("LOG_LEVEL", "INFO").upper())
    logger.propagate = False
    return logger


def short(text: object, limit: int = MAX_PROVIDER_MESSAGE_CHARS) -> str:
    """Flatten and trim a provider message so one log line stays readable."""
    flat = " ".join(str(text).split())
    return flat if len(flat) <= limit else f"{flat[:limit]}…"


def log_settings_report() -> None:
    """Log which settings are present, by name only. Never logs secret values."""
    logger = get_logger("startup")
    missing = [name for name in REQUIRED_SETTINGS if not os.getenv(name, "").strip()]
    present = [name for name in REQUIRED_SETTINGS if name not in missing]
    logger.info("Settings present: %s", ", ".join(present) or "none")
    if missing:
        logger.warning("Settings missing: %s", ", ".join(missing))
    secret = os.getenv("JWT_SECRET", "")
    if secret and len(secret.encode("utf-8")) < 32:
        logger.warning("JWT_SECRET is shorter than 32 characters; sign-in will be refused.")
    for name in OPTIONAL_SETTINGS:
        state = "set" if os.getenv(name, "").strip() else "not set (using the default)"
        logger.info("%s is %s", name, state)
    for name in PUBLIC_SETTINGS:
        value = os.getenv(name, "").strip()
        if value:
            logger.info("%s=%s", name, value)
