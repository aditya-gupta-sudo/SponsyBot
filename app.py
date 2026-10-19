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
from datetime import date, datetime
from decimal import Decimal
from contact_ranking import rank_contact, rank_contacts

from database import (
    get_event_by_id,
    get_event_candidates,
    get_events,
    get_sponsor_directory,
    get_sponsor_global_history,
    get_sponsor_history,
    save_company_candidates,
    save_event,
    update_event,
)
from sponsor_planner import generate_sponsor_plan
from sponsor_research import research_sponsor_plan
from company_extractor import extract_companies
from models import Event
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel

from contact_finder import (
    ContactDiscoveryError,
    find_company_contacts,
)
from email_generator import (
    EmailGenerationError,
    generate_sponsorship_email,
)
from email_sender import EmailSendError, send_email

from outreach_database import (
    finish_email_send,
    get_all_outreach_history,
    get_outreach_history,
    get_selected_company,
    get_sponsor_contacts,
    save_email_draft,
    save_sponsor_contacts,
    claim_email_for_sending,
    set_sponsor_selection,
    update_email_draft
)



BASE_DIR = Path(__file__).resolve().parent
FRONTEND_DIR = BASE_DIR / "frontend"

class SponsorSelectionRequest(BaseModel):
    status: Literal["SELECTED", "REJECTED"]


class SendConfirmation(BaseModel):
    confirm_send: bool


class EmailDraftUpdate(BaseModel):
    subject: str
    body: str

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

@app.get("/sponsors")
def sponsors_page():
    return FileResponse(FRONTEND_DIR / "sponsors.html")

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



@app.put("/api/events/{event_id}")
def edit_event(
    event_id: int,
    event: Event,
    user_id: int = Query(..., gt=0),
):
    """Update an existing event belonging to the requested user."""

    try:
        updated = update_event(event_id, user_id, event)

        if not updated:
            raise HTTPException(
                status_code=404,
                detail="Event not found for this user.",
            )

        return {
            "message": "Event updated successfully.",
            "event_id": event_id,
            "event": event.model_dump(mode="json"),
        }

    except HTTPException:
        raise

    except IntegrityError as error:
        raise HTTPException(
            status_code=400,
            detail="The event violates a database constraint.",
        ) from error

    except Error as error:
        raise HTTPException(
            status_code=500,
            detail="Could not update the event.",
        ) from error



@app.post("/api/events/{event_id}/discover")
def discover_event_sponsors(
    event_id: int,
    user_id: int = Query(..., gt=0),
):
    """Generate, research, extract, and save sponsor candidates."""

    # 1. Confirm that this event belongs to the requested user.
    try:
        event = get_event_by_id(event_id, user_id)
    except Error as error:
        raise HTTPException(
            status_code=500,
            detail="Could not retrieve the event.",
        ) from error

    if event is None:
        raise HTTPException(
            status_code=404,
            detail="Event not found for this user.",
        )

    # 2. Run the external discovery pipeline.
    try:
        plan = generate_sponsor_plan(event)

        research = research_sponsor_plan(
            plan,
            max_queries=6,
            max_results_per_query=5,
        )

        extraction = extract_companies(research)

    except Exception as error:
        import traceback

        print(f"\nSponsor discovery failed for event {event_id}:")
        traceback.print_exc()

        raise HTTPException(
            status_code=502,
            detail=(
                "Sponsor discovery failed while contacting or "
                "processing an external research service. "
                "Check the server terminal for details."
            ),
        ) from error

    candidates = extraction["candidates"]

    # 3. Save the candidates and their supporting evidence.
    try:
        save_result = save_company_candidates(event_id, candidates)

    except Error as error:
        print(f"Database save failed for event {event_id}: {error}")

        raise HTTPException(
            status_code=500,
            detail="Research completed, but candidates could not be saved.",
        ) from error

    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error),
        ) from error

    # 4. Return a summary, not the full research payload.
    return {
        "message": "Sponsor discovery completed.",
        "event_id": event_id,
        "event_name": event["event_name"],
        "searches_run": research["searches_run"],
        "unique_source_count": research["unique_source_count"],
        "candidate_count": extraction["candidate_count"],
        "rejected_candidate_count": extraction[
            "rejected_candidate_count"
        ],
        "saved_count": save_result["saved_count"],
        "skipped_count": save_result["skipped_count"],
        "candidates_url": (
            f"/api/events/{event_id}/candidates?user_id={user_id}"
        ),
    }


@app.get("/api/events/{event_id}/candidates")
def list_event_candidates(
    event_id: int,
    user_id: int = Query(..., gt=0),
):
    """Return saved candidates and their supporting evidence."""

    try:
        event = get_event_by_id(event_id, user_id)

        if event is None:
            raise HTTPException(
                status_code=404,
                detail="Event not found for this user.",
            )

        candidates = get_event_candidates(event_id, user_id)

        # Convert Decimal values into JSON-compatible numbers.
        for candidate in candidates:
            if candidate["ai_score"] is not None:
                candidate["ai_score"] = float(candidate["ai_score"])

        return {
            "event_id": event_id,
            "event_name": event["event_name"],
            "candidate_count": len(candidates),
            "candidates": candidates,
        }

    except HTTPException:
        raise

    except Error as error:
        raise HTTPException(
            status_code=500,
            detail="Could not retrieve sponsor candidates.",
        ) from error


# ---------- Sponsor selection ----------

@app.put("/api/events/{event_id}/sponsors/{company_id}/selection")
def update_sponsor_selection(
    event_id: int,
    company_id: int,
    request: SponsorSelectionRequest,
    user_id: int = Query(..., gt=0),
):
    try:
        updated = set_sponsor_selection(
            event_id,
            company_id,
            user_id,
            request.status,
        )

        if not updated:
            raise HTTPException(
                status_code=404,
                detail="Sponsor not found for this user's event.",
            )

        return {
            "message": "Sponsor selection updated.",
            "event_id": event_id,
            "company_id": company_id,
            "status": request.status,
        }

    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    except Error as error:
        raise HTTPException(
            status_code=500,
            detail="Could not update sponsor selection.",
        ) from error


# ---------- Discover contacts ----------

@app.post(
    "/api/events/{event_id}/sponsors/{company_id}/contacts/discover"
)
def discover_sponsor_contacts(
    event_id: int,
    company_id: int,
    user_id: int = Query(..., gt=0),
):
    try:
        company = get_selected_company(event_id, company_id, user_id)

        if company is None:
            raise HTTPException(
                status_code=404,
                detail=(
                    "Selected sponsor not found. Select the sponsor "
                    "before discovering its contacts."
                ),
            )

        result = find_company_contacts(
            company_name=company["company_name"],
            website=company.get("company_website"),
        )

        save_sponsor_contacts(
            event_id=event_id,
            company_id=company_id,
            contacts=result["contacts"],
            domain=result["domain"],
            website=result["website"],
        )

        contacts = get_sponsor_contacts(
            event_id, company_id, user_id
        )

        for contact in contacts:
            for field, value in contact.items():
                if isinstance(value, (datetime, date)):
                    contact[field] = value.isoformat()
                elif isinstance(value, Decimal):
                    contact[field] = float(value)

        return {
            "message": (
                "Contact discovery completed."
                if contacts
                else "No email contacts were found by Hunter."
            ),
            "event_id": event_id,
            "company_id": company_id,
            "company_name": company["company_name"],
            "website": result["website"],
            "domain": result["domain"],
            "contact_count": len(contacts),
            "contacts": contacts,
        }

    except HTTPException:
        raise
    except ContactDiscoveryError as error:
        raise HTTPException(status_code=502, detail=str(error)) from error
    except Error as error:
        raise HTTPException(
            status_code=500,
            detail="Could not save or retrieve discovered contacts.",
        ) from error


@app.get(
    "/api/events/{event_id}/sponsors/{company_id}/contacts"
)
def list_sponsor_contacts(
    event_id: int,
    company_id: int,
    user_id: int = Query(..., gt=0),
):
    try:
        company = get_selected_company(event_id, company_id, user_id)

        if company is None:
            raise HTTPException(
                status_code=404,
                detail="Selected sponsor not found for this event.",
            )

        contacts = get_sponsor_contacts(
            event_id, company_id, user_id
        )

        contacts = rank_contacts(contacts)

        for contact in contacts:
            for field, value in contact.items():
                if isinstance(value, (datetime, date)):
                    contact[field] = value.isoformat()
                elif isinstance(value, Decimal):
                    contact[field] = float(value)

        return {
            "event_id": event_id,
            "company_id": company_id,
            "contacts": contacts,
        }

    except HTTPException:
        raise
    except Error as error:
        raise HTTPException(
            status_code=500,
            detail="Could not retrieve sponsor contacts.",
        ) from error


# ---------- Generate an email draft ----------

@app.post(
    "/api/events/{event_id}/sponsors/{company_id}/contacts/"
    "{contact_id}/draft"
)
def create_sponsor_email_draft(
    event_id: int,
    company_id: int,
    contact_id: int,
    user_id: int = Query(..., gt=0),
):
    try:
        company = get_selected_company(event_id, company_id, user_id)

        if company is None:
            raise HTTPException(
                status_code=404,
                detail="Select this sponsor before drafting an email.",
            )

        contacts = get_sponsor_contacts(
            event_id, company_id, user_id
        )

        contacts = rank_contacts(contacts)

        contact = next(
            (
                item for item in contacts
                if item["contact_id"] == contact_id
            ),
            None,
        )

        if contact is None:
            raise HTTPException(
                status_code=404,
                detail="Contact not found for this selected sponsor.",
            )

        # Rank the contact only after confirming it exists.
        contact_match = rank_contact(contact)

        if not contact_match["recommended"]:
            raise HTTPException(
                status_code=409,
                detail=(
                    "This contact is not suitable for sponsorship outreach, "
                    "or Hunter marked the email invalid. Choose a recommended "
                    "contact instead."
                ),
            )

        event_data = {
            "event_name": company["event_name"],
            "college": company["college"],
            "city": company["event_city"],
            "state": company["event_state"],
            "event_date": company["event_date"],
            "expected_participants": company["expected_participants"],
            "event_type": company["event_type"],
            "description": company["description"],
            "sponsorship_requirements": company[
                "sponsorship_requirements"
            ],
            "audience_types": company["audience_types"],
            "interests": company["interests"],
            "event_format": company["event_format"],
        }

        draft = generate_sponsorship_email(
            event_data,
            company,
            contact,
        )

        email_id = save_email_draft(
            event_id=event_id,
            company_id=company_id,
            contact_id=contact_id,
            user_id=user_id,
            subject=draft["subject"],
            body=draft["body"],
        )

        if email_id is None:
            raise HTTPException(
                status_code=409,
                detail=(
                    "Could not save draft. Verify the event, sponsor "
                    "selection, and contact."
                ),
            )

        return {
            "message": "Email draft generated and saved.",
            "email_id": email_id,
            "event_id": event_id,
            "company_id": company_id,
            "recipient_email": contact["email_address"],
            "recipient_name": contact.get("full_name"),
            "subject": draft["subject"],
            "body": draft["body"],
            "status": "DRAFT",

            # Contact-ranking information
            "contact_category": contact_match["contact_category"],
            "priority_rank": contact_match["priority_rank"],
            "selection_reason": contact_match["selection_reason"],
            "verification_warning": contact_match["verification_warning"],

            "send_url": (
                f"/api/events/{event_id}/outreach/{email_id}/send"
                f"?user_id={user_id}"
            ),
        }

    except HTTPException:
        raise
    except EmailGenerationError as error:
        raise HTTPException(
            status_code=502,
            detail=str(error),
        ) from error
    except Error as error:
        raise HTTPException(
            status_code=500,
            detail="Could not save the generated email draft.",
        ) from error



# ---------- Edit a draft before sending ----------

@app.put("/api/events/{event_id}/outreach/{email_id}")
def edit_sponsor_email_draft(
    event_id: int,
    email_id: int,
    request: EmailDraftUpdate,
    user_id: int = Query(..., gt=0),
):
    try:
        updated = update_email_draft(
            email_id=email_id,
            event_id=event_id,
            user_id=user_id,
            subject=request.subject,
            body=request.body,
        )

        if not updated:
            raise HTTPException(
                status_code=409,
                detail=(
                    "Draft not found, no changes were made, or the email "
                    "is no longer editable. Only selected sponsors' "
                    "unsent drafts can be edited."
                ),
            )

        return {
            "message": "Email draft updated.",
            "email_id": email_id,
            "status": "DRAFT",
        }

    except HTTPException:
        raise
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    except Error as error:
        raise HTTPException(
            status_code=500,
            detail="Could not update email draft.",
        ) from error


# ---------- Send an approved email ----------

@app.post("/api/events/{event_id}/outreach/{email_id}/send")
def send_sponsor_email(
    event_id: int,
    email_id: int,
    request: SendConfirmation,
    user_id: int = Query(..., gt=0),
):
    if not request.confirm_send:
        raise HTTPException(
            status_code=400,
            detail="Set confirm_send to true only after reviewing the draft.",
        )

    try:
        draft = claim_email_for_sending(
            email_id=email_id,
            event_id=event_id,
            user_id=user_id,
        )

        if draft is None:
            raise HTTPException(
                status_code=409,
                detail=(
                    "This email cannot be sent. Check that it is still "
                    "a DRAFT, belongs to your event, and its sponsor "
                    "is still selected. Already claimed or sent drafts "
                    "cannot be sent again through this endpoint."
                ),
            )

    except HTTPException:
        raise
    except Error as error:
        raise HTTPException(
            status_code=500,
            detail="Could not claim the email draft for sending.",
        ) from error

    try:
        send_email(
            recipient_email=draft["recipient_email"],
            recipient_name=draft.get("recipient_name"),
            subject=draft["subject"],
            body=draft["body"],
        )

    except EmailSendError as error:
        try:
            finish_email_send(
                email_id=email_id,
                event_id=event_id,
                company_id=draft["company_id"],
                success=False,
                error=str(error),
            )
        except Error:
            print(
                f"Could not record the SMTP failure for email {email_id}."
            )

        raise HTTPException(
            status_code=502,
            detail=(
                "The SMTP send failed. The system recorded the failure "
                "if the database update succeeded. Check the SMTP "
                "configuration before trying again."
            ),
        ) from error

    try:
        finish_email_send(
            email_id=email_id,
            event_id=event_id,
            company_id=draft["company_id"],
            success=True,
        )

    except Error as error:
        # SMTP has already accepted the message; do not automatically retry.
        print(
            f"Email {email_id} may have been sent, but its database "
            f"status could not be finalized: {error}"
        )
        raise HTTPException(
            status_code=500,
            detail=(
                "The SMTP server accepted the email, but the database "
                "status update failed. Check the email account and "
                "database before attempting any further send."
            ),
        ) from error

    return {
        "message": "Email accepted by the configured SMTP server.",
        "email_id": email_id,
        "event_id": event_id,
        "company_id": draft["company_id"],
        "recipient_email": draft["recipient_email"],
        "status": "SENT",
    }


# ---------- View draft and send history ----------

@app.get("/api/events/{event_id}/outreach")
def list_event_outreach(
    event_id: int,
    user_id: int = Query(..., gt=0),
):
    try:
        history = get_outreach_history(event_id, user_id)

        for item in history:
            for field, value in item.items():
                if isinstance(value, (datetime, date)):
                    item[field] = value.isoformat()
                elif isinstance(value, Decimal):
                    item[field] = float(value)

        return {
            "event_id": event_id,
            "count": len(history),
            "outreach": history,
        }

    except Error as error:
        raise HTTPException(
            status_code=500,
            detail="Could not retrieve outreach history.",
        ) from error



@app.get("/api/events/{event_id}/sponsors/{company_id}/history")
def list_sponsor_history(
    event_id: int,
    company_id: int,
    user_id: int = Query(..., gt=0),
):
    try:
        history = get_sponsor_history(
            event_id, company_id, user_id
        )

        if history is None:
            raise HTTPException(
                status_code=404,
                detail="Sponsor not found for this user's event.",
            )

        for section in ("previous_events", "sponsorship_evidence"):
            for item in history[section]:
                for field, value in item.items():
                    if isinstance(value, (datetime, date)):
                        item[field] = value.isoformat()
                    elif isinstance(value, Decimal):
                        item[field] = float(value)

        return {
            "event_id": event_id,
            "company_id": company_id,
            **history,
        }

    except HTTPException:
        raise
    except Error as error:
        raise HTTPException(
            status_code=500,
            detail="Could not retrieve sponsor history.",
        ) from error



@app.get("/api/sponsors")
def list_sponsor_directory(
    user_id: int = Query(..., gt=0),
    search: str | None = Query(default=None, max_length=200),
    industry: str | None = Query(default=None, max_length=150),
    sort_by: str = Query(default="name"),
):
    try:
        # Obtain industry options independently of active filters.
        all_sponsors = get_sponsor_directory(
            user_id=user_id,
            sort_by="name",
        )

        sponsors = get_sponsor_directory(
            user_id=user_id,
            search=search,
            industry=industry,
            sort_by=sort_by,
        )

        industries = sorted({
            item["industry"].strip()
            for item in all_sponsors
            if item.get("industry") and item["industry"].strip()
        })

        for item in sponsors:
            if item.get("latest_event_date"):
                item["latest_event_date"] = (
                    item["latest_event_date"].isoformat()
                )

            if item.get("event_count") is not None:
                item["event_count"] = int(item["event_count"])

            if item.get("sponsorship_evidence_count") is not None:
                item["sponsorship_evidence_count"] = int(
                    item["sponsorship_evidence_count"]
                )

        return {
            "count": len(sponsors),
            "industries": industries,
            "sponsors": sponsors,
        }

    except Error as error:
        print(f"Sponsor directory database error: {error!r}")

        raise HTTPException(
            status_code=500,
            detail="Could not retrieve the sponsor directory. Check server logs.",
        ) from error


@app.get("/api/sponsors/{company_id}/history")
def sponsor_global_history(
    company_id: int,
    user_id: int = Query(..., gt=0),
):
    try:
        history = get_sponsor_global_history(company_id, user_id)

        if history is None:
            raise HTTPException(
                status_code=404,
                detail="Sponsor not found in this user's events.",
            )

        for section in ("event_history", "sponsorship_evidence"):
            for item in history[section]:
                for field, value in item.items():
                    if isinstance(value, (datetime, date)):
                        item[field] = value.isoformat()
                    elif isinstance(value, Decimal):
                        item[field] = float(value)

        return history

    except HTTPException:
        raise
    except Error as error:
        raise HTTPException(
            status_code=500,
            detail="Could not retrieve sponsor history.",
        ) from error


@app.get("/api/outreach")
def list_all_outreach(
    user_id: int = Query(..., gt=0),
    search: str | None = Query(default=None, max_length=200),
    status: str | None = Query(default=None, max_length=20),
    sort_by: str = Query(default="newest"),
):
    try:
        records = get_all_outreach_history(
            user_id=user_id,
            search=search,
            status=status,
            sort_by=sort_by,
        )

        for item in records:
            for field, value in item.items():
                if isinstance(value, (datetime, date)):
                    item[field] = value.isoformat()
                elif isinstance(value, Decimal):
                    item[field] = float(value)

        return {
            "count": len(records),
            "outreach": records,
        }

    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    except Error as error:
        raise HTTPException(
            status_code=500,
            detail="Could not retrieve outreach history.",
        ) from error


app.mount(
    "/static",
    StaticFiles(directory=FRONTEND_DIR),
    name="static",
)

