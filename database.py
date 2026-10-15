# Part A
# os — reads environment variables, such as the database username and password.
# Path — works with filesystem paths reliably on Windows.
# mysql.connector — provides Python functions for connecting to MySQL.
# load_dotenv — loads variables from a .env file into the environment.
import json
import os
from pathlib import Path

import mysql.connector
from dotenv import load_dotenv

# Part B
# Always load .env from the main SponsyBot folder.
# __file__ refers to the current Python file, database.py.
# .resolve() produces its absolute path.
# .parent gives its containing directory.
# BASE_DIR / ".env" constructs the path to .env.
BASE_DIR = Path(__file__).resolve().parent 
load_dotenv(BASE_DIR / ".env")
# This is why the code can find .env even if you start the application 
# from a different working directory.


# Part C
# Important: the function only opens a connection. 
# It doesn't create tables, insert data, or start the FastAPI server.
def get_connection():
    """Create and return a connection to the MySQL database."""

    return mysql.connector.connect(
        host=os.getenv("DB_HOST", "127.0.0.1"),
        port=int(os.getenv("DB_PORT", "3306")),
        user=os.getenv("DB_USER"),
        password=os.getenv("DB_PASSWORD"),
        database=os.getenv("DB_NAME", "sponsybot"),
    )


# Part D
# This function saves an event submitted to the application.

def save_event(event, user_id):
    connection = get_connection()

    try:
        cursor = connection.cursor()

        query = """
            INSERT INTO events (
                user_id,
                event_name,
                college,
                city,
                state,
                event_date,
                expected_participants,
                event_type,
                description,
                sponsorship_requirements,
                age_groups,
                audience_types,
                interests,
                geographic_reach,
                spending_profile,
                event_format
            )
            VALUES (
                %s, %s, %s, %s, %s, %s, %s, %s,
                %s, %s, %s, %s, %s, %s, %s, %s
            )
        """

        values = (
            user_id,
            event.event_name,
            event.college,
            event.city,
            event.state,
            event.event_date,
            event.expected_participants,
            event.event_type,
            event.description,
            ", ".join(event.sponsorship_requirements),
            json.dumps(event.age_groups),
            json.dumps(event.audience_types),
            json.dumps(event.interests),
            event.geographic_reach,
            event.spending_profile,
            event.event_format,
        )

        cursor.execute(query, values)
        connection.commit()

        return cursor.lastrowid

    except Exception:
        connection.rollback()
        raise

    finally:
        connection.close()

def get_events(user_id):
    connection = get_connection()

    try:
        cursor = connection.cursor(dictionary=True)

        query = """
            SELECT
                event_id,
                user_id,
                event_name,
                college,
                city,
                state,
                event_date,
                expected_participants,
                event_type,
                description,
                sponsorship_requirements
            FROM events
            WHERE user_id = %s
            ORDER BY event_id DESC
        """

        cursor.execute(query, (user_id,))
        return cursor.fetchall()

    finally:
        connection.close()


def get_event_by_id(event_id, user_id):
    """Retrieve one event, including its audience profile."""

    connection = get_connection()

    try:
        cursor = connection.cursor(dictionary=True)

        query = """
            SELECT
                event_id,
                user_id,
                event_name,
                college,
                city,
                state,
                event_date,
                expected_participants,
                event_type,
                description,
                sponsorship_requirements,
                age_groups,
                audience_types,
                interests,
                geographic_reach,
                spending_profile,
                event_format
            FROM events
            WHERE event_id = %s AND user_id = %s
            LIMIT 1
        """

        cursor.execute(query, (event_id, user_id))
        event = cursor.fetchone()

        if event is None:
            return None

        # Normalize JSON fields for the discovery engine.
        for field in ("age_groups", "audience_types", "interests"):
            value = event[field]

            if isinstance(value, str):
                event[field] = json.loads(value)
            elif value is None:
                event[field] = []

        # Normalize the sponsorship requirements.
        requirements = event["sponsorship_requirements"]

        if isinstance(requirements, str):
            event["sponsorship_requirements"] = [
                item.strip()
                for item in requirements.split(",")
                if item.strip()
            ]
        elif requirements is None:
            event["sponsorship_requirements"] = []

        return event

    finally:
        connection.close()

def save_company_candidates(event_id, candidates):
    """
    Save extracted sponsor candidates and their evidence.

    Args:
        event_id: Existing event ID in the events table.
        candidates: List of candidate dictionaries from
                    company_candidates_test.json.

    Returns:
        A summary of the number of candidates processed.
    """

    if not isinstance(candidates, list):
        raise ValueError("candidates must be a list")

    connection = get_connection()

    try:
        cursor = connection.cursor()

        # Confirm that the event exists before saving candidates.
        cursor.execute(
            "SELECT event_id FROM events WHERE event_id = %s",
            (event_id,)
        )

        if cursor.fetchone() is None:
            raise ValueError(f"Event ID {event_id} does not exist")

        saved_count = 0
        skipped_count = 0

        for candidate in candidates:
            company_name = (candidate.get("company_name") or "").strip()
            source_url = (candidate.get("source_url") or "").strip()

            # Both fields are necessary for a useful candidate record.
            if not company_name or not source_url:
                skipped_count += 1
                continue

            website = candidate.get("website")
            industry = candidate.get("industry")

            # 1. Insert the company if it does not already exist.
            # The UNIQUE constraint on company_name prevents duplicates.
            cursor.execute(
                """
                INSERT INTO companies (company_name, website, industry)
                VALUES (%s, %s, %s)
                ON DUPLICATE KEY UPDATE
                    company_id = LAST_INSERT_ID(company_id),
                    website = COALESCE(VALUES(website), website),
                    industry = COALESCE(VALUES(industry), industry)
                """,
                (company_name, website, industry)
            )

            company_id = cursor.lastrowid

            # 2. Link the company to this event.
            # Keep existing status and human ranking if the relationship
            # already exists. Convert ORGANIZER to BOTH when AI also finds it.
            cursor.execute(
                """
                INSERT INTO event_companies (
                    event_id,
                    company_id,
                    discovery_source,
                    ai_score,
                    status
                )
                VALUES (%s, %s, 'AI', NULL, 'DISCOVERED')
                ON DUPLICATE KEY UPDATE
                    discovery_source = CASE
                        WHEN discovery_source = 'ORGANIZER' THEN 'BOTH'
                        ELSE discovery_source
                    END
                """,
                (event_id, company_id)
            )

            # 3. Store the evidence associated with this candidate.
            cursor.execute(
                """
                INSERT INTO company_research_sources (
                    event_id,
                    company_id,
                    source_url,
                    source_title,
                    evidence_snippet,
                    research_type
                )
                VALUES (%s, %s, %s, %s, %s, %s)
                ON DUPLICATE KEY UPDATE
                    source_title = COALESCE(
                        VALUES(source_title), source_title
                    ),
                    evidence_snippet = COALESCE(
                        VALUES(evidence_snippet), evidence_snippet
                    ),
                    research_type = COALESCE(
                        VALUES(research_type), research_type
                    )
                """,
                (
                    event_id,
                    company_id,
                    source_url,
                    candidate.get("source_title"),
                    candidate.get("evidence_snippet"),
                    candidate.get("evidence_type")
                )
            )

            saved_count += 1

        # All inserts and updates succeed together, or are rolled back.
        connection.commit()

        return {
            "event_id": event_id,
            "saved_count": saved_count,
            "skipped_count": skipped_count
        }

    except Exception:
        connection.rollback()
        raise

    finally:
        connection.close()