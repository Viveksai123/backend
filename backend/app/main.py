from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.routes.ml import router as ml_router
from app.routes.submit import router as submit_router

app = FastAPI(title="Cybercrime Evidence API")

app.include_router(ml_router)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],  # frontend URL
    allow_credentials=True,
    allow_methods=["*"],  # GET, POST, PUT, DELETE, etc.
    allow_headers=["*"],
)

# Routes
app.include_router(submit_router)
