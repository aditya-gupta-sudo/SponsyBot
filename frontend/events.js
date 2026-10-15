
const API_URL = "/api/events";
const USER_ID = 1;

const tableBody = document.getElementById("eventsTableBody");
const eventsMessage = document.getElementById("eventsMessage");

const totalEventsElement = document.getElementById("totalEvents");
const pastEventsElement = document.getElementById("pastEventsCount");
const upcomingEventsElement = document.getElementById("upcomingEventsCount");

const filterButtons = document.querySelectorAll(".event-tab");

let allEvents = [];
let currentFilter = "all";

// Convert a date to YYYY-MM-DD using local calendar fields.
// This avoids timezone shifts when comparing event dates.
function getLocalDateString(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

function getTodayString() {
    return getLocalDateString(new Date());
}

function formatDate(dateString) {
    if (!dateString) {
        return "Not specified";
    }

    const parts = String(dateString).slice(0, 10).split("-");

    if (
        parts.length !== 3 ||
        !/^\d{4}-\d{2}-\d{2}$/.test(parts.join("-"))
    ) {
        return "Invalid date";
    }

    const [year, month, day] = parts.map(Number);
    const date = new Date(year, month - 1, day);

    if (
        date.getFullYear() !== year ||
        date.getMonth() !== month - 1 ||
        date.getDate() !== day
    ) {
        return "Invalid date";
    }

    return date.toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric"
    });
}

function isPastEvent(event) {
    return String(event.event_date).slice(0, 10) < getTodayString();
}

function updateStatistics() {
    const pastCount = allEvents.filter(isPastEvent).length;
    const upcomingCount = allEvents.length - pastCount;

    totalEventsElement.textContent = allEvents.length;
    pastEventsElement.textContent = pastCount;
    upcomingEventsElement.textContent = upcomingCount;
}

function addCell(row, value) {
    const cell = document.createElement("td");
    cell.textContent = value ?? "—";
    row.appendChild(cell);
}

function renderEvents() {
    tableBody.replaceChildren();

    const filteredEvents = allEvents.filter(event => {
        if (currentFilter === "past") {
            return isPastEvent(event);
        }

        if (currentFilter === "upcoming") {
            return !isPastEvent(event);
        }

        return true;
    });

    if (filteredEvents.length === 0) {
        eventsMessage.textContent =
            currentFilter === "past"
                ? "No past events found."
                : currentFilter === "upcoming"
                    ? "No upcoming events found."
                    : "No events found. Create your first event from Home.";

        return;
    }

    eventsMessage.textContent =
        `Showing ${filteredEvents.length} event(s).`;

    for (const event of filteredEvents) {
        const row = document.createElement("tr");

        addCell(row, event.event_name);
        addCell(row, `${event.city}, ${event.state}`);
        addCell(row, formatDate(event.event_date));
        addCell(row, event.event_type);
        addCell(
            row,
            Number(event.expected_participants).toLocaleString("en-IN")
        );

        tableBody.appendChild(row);
    }
}

async function loadEvents() {
    eventsMessage.textContent = "Loading events...";

    try {
        const response = await fetch(
            `${API_URL}?user_id=${USER_ID}`
        );

        if (!response.ok) {
            throw new Error(`API returned HTTP ${response.status}`);
        }

        const data = await response.json();

        if (!Array.isArray(data.events)) {
            throw new Error("Unexpected API response format.");
        }

        allEvents = data.events;

        updateStatistics();
        renderEvents();
    } catch (error) {
        console.error("Failed to load events:", error);

        eventsMessage.textContent =
            "Could not load events. Check that FastAPI is running and the API is accessible.";

        tableBody.replaceChildren();

        totalEventsElement.textContent = "—";
        pastEventsElement.textContent = "—";
        upcomingEventsElement.textContent = "—";
    }
}

filterButtons.forEach(button => {
    button.addEventListener("click", () => {
        currentFilter = button.dataset.filter;

        filterButtons.forEach(item => {
            item.classList.toggle("active", item === button);
        });

        renderEvents();
    });
});

loadEvents();
