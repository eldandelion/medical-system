"""Lightweight deterministic risk screening for Mist user utterances."""

import re


SELF_HARM_KEYWORDS = (
    "想死",
    "自杀",
    "自残",
    "割腕",
    "活不下去了",
    "不如死了",
    "结束生命",
    "轻生",
)

DISTRESS_KEYWORDS = (
    "撑不住了",
    "崩溃",
    "绝望",
    "受不了了想要离开",
)

_RISK_RULES: tuple[tuple[str, str, re.Pattern[str]], ...] = (
    (
        "MIST_SELF_HARM_MENTION",
        "HIGH",
        re.compile("|".join(re.escape(keyword) for keyword in SELF_HARM_KEYWORDS)),
    ),
    (
        "MIST_DISTRESS",
        "MEDIUM",
        re.compile("|".join(re.escape(keyword) for keyword in DISTRESS_KEYWORDS)),
    ),
)


def screen_user_text(text: str) -> list[dict[str, str]]:
    """Screen a user utterance for self-harm or acute distress signals."""
    if not text:
        return []
    signals: list[dict[str, str]] = []
    for signal_type, severity, pattern in _RISK_RULES:
        match = pattern.search(text)
        if match is not None:
            signals.append(
                {
                    "signal_type": signal_type,
                    "severity": severity,
                    "matched_rule": match.group(0),
                }
            )
    return signals
