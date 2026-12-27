import httpx

VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify"


class TurnstileUnavailable(Exception):
    pass


async def verify_turnstile(secret: str, token: str, remote_ip: str | None = None) -> bool:
    """Ask Cloudflare whether a CAPTCHA token is genuine. Tokens work once only."""
    data = {"secret": secret, "response": token}
    if remote_ip:
        data["remoteip"] = remote_ip
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            response = await client.post(VERIFY_URL, data=data)
            response.raise_for_status()
            return response.json().get("success") is True
    except (httpx.HTTPError, ValueError) as exc:
        raise TurnstileUnavailable from exc
