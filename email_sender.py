
# email_sender.py

import os
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr

from dotenv import load_dotenv

load_dotenv()


class EmailSendError(Exception):
    """Raised when an SMTP send fails."""


def send_email(recipient_email, recipient_name, subject, body):
    host = os.getenv("SMTP_HOST")
    username = os.getenv("SMTP_USERNAME")
    password = os.getenv("SMTP_PASSWORD")
    from_email = os.getenv("SMTP_FROM_EMAIL") or username

    try:
        port = int(os.getenv("SMTP_PORT", "587"))
    except ValueError as error:
        raise EmailSendError("SMTP_PORT must be a number.") from error

    if not all([host, username, password, from_email]):
        raise EmailSendError(
            "SMTP_HOST, SMTP_USERNAME, SMTP_PASSWORD, and "
            "SMTP_FROM_EMAIL must be configured in .env."
        )

    message = EmailMessage()
    message["From"] = formataddr(("SponsyBot Organizer", from_email))

    if recipient_name:
        message["To"] = formataddr((recipient_name, recipient_email))
    else:
        message["To"] = recipient_email

    message["Subject"] = subject
    message["Reply-To"] = from_email
    message.set_content(body)

    try:
        context = ssl.create_default_context()

        with smtplib.SMTP(host, port, timeout=30) as server:
            server.ehlo()
            server.starttls(context=context)
            server.ehlo()
            server.login(username, password)
            server.send_message(message)

    except (smtplib.SMTPException, OSError) as error:
        # Do not put credentials or the full message into logs.
        raise EmailSendError(
            "The SMTP server failed to send the email. "
            "Check the SMTP configuration and server logs."
        ) from error
