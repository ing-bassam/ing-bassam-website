"""Öffentliche Autorenprofile für Fachbeiträge und Leitfäden."""

import html

# Der öffentliche Autorenname ist die vom Büro festgelegte Kurzform.
AUTOR_NAME = "Karim Abu Elkheir"
AUTOR_GRAD = "M. Sc."
AUTOR_VORGABE = f"{AUTOR_GRAD} {AUTOR_NAME}"
PROFIL = "https://ing-bassam.de/buero/"


def profil_url(name: str) -> str | None:
    return PROFIL if name == AUTOR_NAME else None


def autorenlink(anzeige: str, name: str) -> str:
    """Verlinkt den Namen nur mit dem Profil der tatsächlich genannten Person."""
    text = html.escape(anzeige)
    url = profil_url(name)
    return f'<a href="{url}" rel="author" hreflang="de">{text}</a>' if url else text
