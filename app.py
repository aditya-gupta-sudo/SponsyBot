# FastAPI — creates the web application.
# HTTPException — returns an HTTP error response when something fails.
# Query — configures and validates query parameters in a URL.
# FileResponse — serves your HTML file.
# StaticFiles — serves CSS, JavaScript, and other static assets.
# Error — catches general MySQL Connector errors.
# IntegrityError — catches database integrity violations, such as a foreign-key failure.
# save_event — imports the database function we just examined.
# Event — imports your Pydantic model for event validation
from pathlib import Path
from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from mysql.connector import Error, IntegrityError

from database import get_event_by_id, get_events, save_event
from models import Event


BASE_DIR = Path(__file__).resolve().parent
FRONTEND_DIR = BASE_DIR / "frontend"

# FastAPI(...) creates the application object. 
# Uvicorn uses this object to serve HTTP requests
app = FastAPI(title="SponsyBot API")

# everything happens wrt browser
# @app.get("/") -This is a route decorator. It tells FastAPI:
# -When the browser sends an HTTP GET request to /, execute the home() function.

# def home(): This defines the Python function that handles the request. 
# -FastAPI calls this function when the route matches.
# return FileResponse(FRONTEND_DIR / "index.html")
# -This tells FastAPI to send the contents of your index.html file to the browser.
@app.get("/")
def home():
    return FileResponse(FRONTEND_DIR / "index.html")

# event: Event tells FastAPI to validate the incoming JSON 
# -using your Pydantic Event model.
# user_id: int says the query parameter must be an integer.
# Query(..., gt=0) makes the parameter mandatory (...) 
# -and requires it to be greater than zero.
@app.post("/events")
def create_event(
    event: Event,
    user_id: int = Query(..., gt=0),
):
    try:
        event_id = save_event(event, user_id)

        return {
            "message": "Event saved successfully",
            "event_id": event_id,
# event.model_dump(mode="json") converts the Pydantic model into a 
# -dictionary using JSON-compatible representations, including dates.
            "event": event.model_dump(mode="json"),
        }

# An IntegrityError can occur if the referenced user doesn't exist or 
# -a database constraint is violated. The API returns HTTP 400 Bad Request.
    except IntegrityError as error:
        raise HTTPException(
            status_code=400,
            detail=(
                "The user_id must refer to an existing user, "
                "and the submitted event must satisfy the "
                "database constraints."
            ),
        ) from error

#    Other MySQL errors become HTTP 500 Internal Server Error.
    except Error as error:
        raise HTTPException(
            status_code=500,
            detail="Database operation failed.",
        ) from error


@app.get("/events")
def events_page():
    return FileResponse(FRONTEND_DIR / "events.html")



@app.get("/api/events")
def list_events(user_id: int = Query(..., gt=0)):
    try:
        events = get_events(user_id)
        return {"events": events}

    except Error as error:
        raise HTTPException(
            status_code=500,
            detail="Could not retrieve events from the database."
        ) from error



@app.get("/api/events/{event_id}")
def get_event_details(
    event_id: int,
    user_id: int = Query(..., gt=0),
):
    try:
        event = get_event_by_id(event_id, user_id)

        if event is None:
            raise HTTPException(
                status_code=404,
                detail="Event not found for this user.",
            )

        # Convert the date to a JSON-compatible string.
        event["event_date"] = event["event_date"].isoformat()

        return {"event": event}

    except Error as error:
        raise HTTPException(
            status_code=500,
            detail="Could not retrieve event details.",
        ) from error


app.mount(
    "/static",
    StaticFiles(directory=FRONTEND_DIR),
    name="static",
)

