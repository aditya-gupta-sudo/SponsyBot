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
