"""Settings, read once from the environment (and a local .env file)."""

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]


@dataclass(frozen=True)
class Settings:
    api_key: str = ""
    model: str = "gemini-3.8-flash"
    demo: bool = False
    requests_per_minute: int = 20
    web_dir: Path = ROOT / "web" / "dist"

    @property
    def ready(self) -> bool:
        return self.demo or bool(self.api_key)


def load_settings() -> Settings:
    load_dotenv(ROOT / ".env")
    return Settings(
        api_key=os.getenv("GEMINI_API_KEY", "").strip(),
        model=os.getenv("NETRA_MODEL", "").strip() or Settings.model,
        demo=os.getenv("NETRA_DEMO", "").strip().lower() in {"1", "true", "yes"},
        requests_per_minute=int(
            os.getenv("NETRA_REQUESTS_PER_MINUTE", "") or Settings.requests_per_minute
        ),
    )
