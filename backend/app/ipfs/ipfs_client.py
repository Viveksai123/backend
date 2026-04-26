import requests
from app.config import IPFS_URL

# IPFS_URL should be: "http://127.0.0.1:5001"

def upload(path: str) -> str:
    with open(path, "rb") as f:
        response = requests.post(
            f"{IPFS_URL}/api/v0/add",
            files={"file": f},
        )

    response.raise_for_status()
    data = response.json()
    return data["Hash"]
