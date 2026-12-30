import os
import time
import logging
import jwt
from jwt import PyJWKClient

logger = logging.getLogger(__name__)

_jwks_client: PyJWKClient | None = None
_last_jwks_refresh = 0.0

def verify_user_token_header(auth_header: str | None) -> dict | None:
    global _jwks_client, _last_jwks_refresh
    issuer = os.environ.get("USER_TOKEN_ISSUER")
    verify_flag = os.environ.get("VERIFY_USER_TOKEN", "true").lower() == "true"
    
    if not issuer or not verify_flag:
        return {"sub": "local-dev-user", "email": "dev@applied.co"}
        
    if not auth_header or not auth_header.startswith("Bearer "):
        raise ValueError("Missing or malformed Authorization header")
        
    token = auth_header.split(" ")[1]
    
    jwks_url = f"{issuer.rstrip('/')}/.well-known/jwks.json"
    if _jwks_client is None or (time.time() - _last_jwks_refresh > 60):
        _jwks_client = PyJWKClient(jwks_url)
        _last_jwks_refresh = time.time()
        
    try:
        signing_key = _jwks_client.get_signing_key_from_jwt(token)
        payload = jwt.decode(
            token,
            signing_key.key,
            algorithms=["RS256"],
            issuer=issuer,
            options={"verify_signature": True, "verify_issuer": True, "verify_exp": True}
        )
        return payload
    except jwt.PyJWTError as e:
        logger.warning(f"JWT verification failed: {e}")
        raise ValueError(f"Invalid user token: {e}") from e
