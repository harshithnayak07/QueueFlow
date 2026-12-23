from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "QueueFlow AI"
    env: str = "dev"
    database_url: str = "sqlite:///./queueflow.db"
    secret_key: str = "change-me-in-env"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 720  # 12h: covers an owner working day
    upload_dir: str = "data/uploads"  # S4: recorded-video storage (gitignored)
    max_video_mb: int = 50  # S4: MVP upload cap (assumption, matches service)
    max_image_mb: int = 10  # queue-image upload cap (matches upload UI)
    # CORS origins for browser API calls. Production MUST set this to the
    # exact deployed origin(s); dev keeps "*" for file:// iteration.
    cors_origins: str = "http://127.0.0.1:8000,http://localhost:8000"
    # Public Google Sign-In client ID, shared with the browser via the auth API.
    google_client_id: str = (
        "650223765036-q2s9vdbg607mett9ld348plp46s36p54.apps.googleusercontent.com"
    )

    @field_validator("google_client_id")
    @classmethod
    def strip_google_client_id(cls, value: str) -> str:
        return value.strip()


settings = Settings()
