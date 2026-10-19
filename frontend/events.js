
const API_URL = "/api/events";
const USER_ID = 1;

const tableBody = document.getElementById("eventsTableBody");
const eventsMessage = document.getElementById("eventsMessage");

const totalEventsElement = document.getElementById("totalEvents");
const pastEventsElement = document.getElementById("pastEventsCount");
const upcomingEventsElement = document.getElementById("upcomingEventsCount");

const filterButtons = document.querySelectorAll(".event-tab");

const editDialog = document.getElementById("eventEditDialog");
const editForm = document.getElementById("eventEditForm");
const editMessage = document.getElementById("editMessage");
const editingEventId = document.getElementById("editingEventId");
const saveEventButton = document.getElementById("saveEventButton");

const reviewSection = document.getElementById("sponsorReviewSection");
const reviewTitle = document.getElementById("sponsorReviewTitle");
const reviewMessage = document.getElementById("sponsorReviewMessage");
const candidatesContainer = document.getElementById("sponsorCandidates");
const runDiscoveryButton = document.getElementById("runDiscoveryButton");

let allEvents = [];
let currentFilter = "all";
let editingEvent = null;
let activeSponsorEvent = null;

function getTodayString() {
    const date = new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

function formatDate(value) {
    if (!value) return "Not specified";

    const parts = String(value).slice(0, 10).split("-");

    if (parts.length !== 3 || parts.some(part => !part)) {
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

    totalEventsElement.textContent = allEvents.length;
    pastEventsElement.textContent = pastCount;
    upcomingEventsElement.textContent = allEvents.length - pastCount;
}

function addCell(row, value) {
    const cell = document.createElement("td");
    cell.textContent = value ?? "—";
    row.appendChild(cell);
    return cell;
}

function createButton(label, className, handler) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = label;
    button.addEventListener("click", handler);
    return button;
}

function renderEvents() {
    tableBody.replaceChildren();

    const filtered = allEvents.filter(event => {
        if (currentFilter === "past") return isPastEvent(event);
        if (currentFilter === "upcoming") return !isPastEvent(event);
        return true;
    });

    if (filtered.length === 0) {
        eventsMessage.textContent =
            currentFilter === "past"
                ? "No past events found."
                : currentFilter === "upcoming"
                    ? "No upcoming events found."
                    : "No events found. Create your first event from Home.";

        return;
    }

    eventsMessage.textContent = `Showing ${filtered.length} event(s).`;

    for (const event of filtered) {
        const row = document.createElement("tr");

        addCell(row, event.event_id);
        addCell(row, event.event_name);

        const detailsCell = addCell(row, "");
        detailsCell.appendChild(
            createButton(
                "View / Edit",
                "button button-secondary",
                () => openEditDialog(event.event_id)
            )
        );

        const sponsorCell = addCell(row, "");
        sponsorCell.appendChild(
            createButton(
                "View Sponsors",
                "button button-primary",
                () => openSponsorReview(event)
            )
        );

        tableBody.appendChild(row);
    }
}

function parseArray(value) {
    if (Array.isArray(value)) return value;

    if (typeof value === "string" && value.trim()) {
        try {
            const parsed = JSON.parse(value);
            if (Array.isArray(parsed)) return parsed;
        } catch {
            // Fall through to comma-separated parsing.
        }

        return value.split(",").map(item => item.trim()).filter(Boolean);
    }

    return [];
}

function setField(name, value) {
    const field = editForm.elements.namedItem(name);
    if (!field) return;

    if (field.tagName === "TEXTAREA" &&
        ["sponsorship_requirements", "age_groups",
         "audience_types", "interests"].includes(name)) {
        field.value = parseArray(value).join(", ");
    } else if (name === "event_date" && value) {
        field.value = String(value).slice(0, 10);
    } else {
        field.value = value ?? "";
    }
}

function getArrayField(name) {
    return editForm.elements.namedItem(name).value
        .split(",")
        .map(item => item.trim())
        .filter(Boolean);
}

async function openEditDialog(eventId) {
    editMessage.textContent = "Loading event details...";
    editingEventId.textContent = `#${eventId}`;
    saveEventButton.disabled = true;

    editForm.reset();
    editDialog.showModal();

    try {
        const response = await fetch(
            `${API_URL}/${eventId}?user_id=${USER_ID}`
        );

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const data = await response.json();
        editingEvent = data.event;

        const arrayFields = [
            "sponsorship_requirements",
            "age_groups",
            "audience_types",
            "interests"
        ];

        for (const field of [
            "event_name",
            "college",
            "city",
            "state",
            "event_date",
            "expected_participants",
            "event_type",
            "description",
            "geographic_reach",
            "spending_profile",
            "event_format",
            ...arrayFields
        ]) {
            setField(field, editingEvent[field]);
        }

        editMessage.textContent =
            "Edit the fields below and save your changes.";
        saveEventButton.disabled = false;
    } catch (error) {
        console.error("Failed to load event:", error);
        editMessage.textContent =
            "Could not load event details. Check the server.";
    }
}

function closeEditDialog() {
    editDialog.close();
    editingEvent = null;
}

document.getElementById("closeEditDialog")
    .addEventListener("click", closeEditDialog);

document.getElementById("cancelEditButton")
    .addEventListener("click", closeEditDialog);

editForm.addEventListener("submit", async event => {
    event.preventDefault();

    if (!editingEvent) return;

    const payload = {
        event_name: editForm.elements.namedItem("event_name").value.trim(),
        college: editForm.elements.namedItem("college").value.trim(),
        city: editForm.elements.namedItem("city").value.trim(),
        state: editForm.elements.namedItem("state").value.trim(),
        event_date: editForm.elements.namedItem("event_date").value,
        expected_participants: Number(
            editForm.elements.namedItem("expected_participants").value
        ),
        event_type: editForm.elements.namedItem("event_type").value.trim(),
        description: editForm.elements.namedItem("description").value.trim(),
        sponsorship_requirements: getArrayField("sponsorship_requirements"),
        age_groups: getArrayField("age_groups"),
        audience_types: getArrayField("audience_types"),
        interests: getArrayField("interests"),
        geographic_reach:
            editForm.elements.namedItem("geographic_reach").value.trim(),
        spending_profile:
            editForm.elements.namedItem("spending_profile").value,
        event_format: editForm.elements.namedItem("event_format").value
    };

    saveEventButton.disabled = true;
    editMessage.textContent = "Saving changes...";

    try {
        const response = await fetch(
            `${API_URL}/${editingEvent.event_id}?user_id=${USER_ID}`,
            {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            }
        );

        const data = await response.json();

        if (!response.ok) {
            const detail = Array.isArray(data.detail)
                ? data.detail.map(item =>
                    `${item.loc?.join(".") || "field"}: ${item.msg}`
                  ).join("; ")
                : data.detail || `HTTP ${response.status}`;

            throw new Error(detail);
        }

        editMessage.textContent = "Event updated successfully.";
        await loadEvents();
        closeEditDialog();
    } catch (error) {
        console.error("Failed to update event:", error);
        editMessage.textContent = `Update failed: ${error.message}`;
    } finally {
        saveEventButton.disabled = false;
    }
});

function addText(card, label, value) {
    if (value === null || value === undefined || value === "") return;

    const paragraph = document.createElement("p");
    const strong = document.createElement("strong");

    strong.textContent = `${label}: `;
    paragraph.appendChild(strong);
    paragraph.appendChild(document.createTextNode(String(value)));
    card.appendChild(paragraph);
}

function addSourceLink(card, url, label = "View research source") {
    if (!url) return;

    try {
        const parsed = new URL(url);

        if (!["https:", "http:"].includes(parsed.protocol)) return;

        const link = document.createElement("a");
        link.href = parsed.href;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = label;
        card.appendChild(link);
    } catch {
        // Ignore malformed URLs.
    }
}


function renderCandidates(candidates) {
    candidatesContainer.replaceChildren();

    if (!candidates.length) {
        reviewMessage.textContent =
            "No saved candidates for this event. You can run sponsor discovery.";
        return;
    }

    const ranked = [...candidates].sort((a, b) => {
        const scoreA = a.ai_score == null ? -Infinity : Number(a.ai_score);
        const scoreB = b.ai_score == null ? -Infinity : Number(b.ai_score);
        if (scoreA !== scoreB) return scoreB - scoreA;

        const rankA = a.human_rank == null ? Infinity : Number(a.human_rank);
        const rankB = b.human_rank == null ? Infinity : Number(b.human_rank);
        if (rankA !== rankB) return rankA - rankB;

        return String(a.company_name || "").localeCompare(
            String(b.company_name || "")
        );
    });

    reviewMessage.textContent =
        `${ranked.length} saved sponsor candidate(s).`;

    for (const [index, candidate] of ranked.entries()) {
        const card = document.createElement("article");
        card.className = "candidate-card";

        const heading = document.createElement("h3");
        heading.textContent = candidate.company_name || "Unnamed company";
        card.appendChild(heading);

        const status = String(candidate.status || "DISCOVERED").toUpperCase();
        const rank = candidate.human_rank ??
            (candidate.ai_score != null ? index + 1 : "Unranked");

        addText(card, "Company ID", candidate.company_id);
        addText(card, "Rank", rank);
        addText(card, "Industry", candidate.industry);
        addText(card, "Status", status);
        addText(card, "Discovery source", candidate.discovery_source);
        addText(card, "Relevance score", candidate.ai_score);
        addText(card, "Research evidence", candidate.evidence_snippet);
        addSourceLink(card, candidate.website, "Company website");
        addSourceLink(card, candidate.source_url, "Research source");

        const actions = document.createElement("div");
        actions.className = "candidate-actions";

        if (!["CONTACTED", "CLOSED"].includes(status)) {
            actions.appendChild(createButton(
                status === "SELECTED" ? "Reject Sponsor" : "Select Sponsor",
                "button button-secondary",
                () => updateSponsorSelection(
                    activeSponsorEvent.event_id,
                    candidate.company_id,
                    status === "SELECTED" ? "REJECTED" : "SELECTED"
                )
            ));
        }

        actions.appendChild(createButton(
            "Sponsor History",
            "button button-secondary",
            () => loadCompanyHistory(
                activeSponsorEvent.event_id,
                candidate.company_id,
                card
            )
        ));

        if (status === "SELECTED") {
            actions.appendChild(createButton(
                "Find Contacts",
                "button button-primary",
                () => discoverSponsorContacts(
                    activeSponsorEvent.event_id,
                    candidate.company_id,
                    card
                )
            ));

            actions.appendChild(createButton(
                "View Contacts",
                "button button-secondary",
                () => loadSponsorContacts(
                    activeSponsorEvent.event_id,
                    candidate.company_id,
                    card
                )
            ));
        }

        actions.appendChild(createButton(
            "Outreach History",
            "button button-secondary",
            () => loadOutreachHistory(
                activeSponsorEvent.event_id,
                candidate.company_id,
                card
            )
        ));

        card.appendChild(actions);
        candidatesContainer.appendChild(card);
    }
}


// ---------- Shared helpers ----------

function getOrCreatePanel(card, className) {
    let panel = card.querySelector(`.${className}`);

    if (!panel) {
        panel = document.createElement("div");
        panel.className = className;
        card.appendChild(panel);
    }

    panel.replaceChildren();
    return panel;
}

function addPanelMessage(panel, message) {
    const paragraph = document.createElement("p");
    paragraph.textContent = message;
    panel.appendChild(paragraph);
}

async function readApiResponse(response) {
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        const detail = typeof data.detail === "string"
            ? data.detail
            : `HTTP ${response.status}`;

        throw new Error(detail);
    }

    return data;
}


// ---------- Select or reject a sponsor ----------

async function updateSponsorSelection(eventId, companyId, status) {
    try {
        const response = await fetch(
            `${API_URL}/${eventId}/sponsors/${companyId}/selection?user_id=${USER_ID}`,
            {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status })
            }
        );

        await readApiResponse(response);
        await loadCandidates(eventId);
    } catch (error) {
        alert(`Could not update sponsor selection: ${error.message}`);
    }
}


// ---------- Discover and list contacts ----------

async function discoverSponsorContacts(eventId, companyId, card) {
    const panel = getOrCreatePanel(card, "sponsor-contact-panel");
    addPanelMessage(panel, "Searching for suitable company contacts...");

    try {
        const response = await fetch(
            `${API_URL}/${eventId}/sponsors/${companyId}/contacts/discover?user_id=${USER_ID}`,
            { method: "POST" }
        );

        const data = await readApiResponse(response);

        await loadSponsorContacts(eventId, companyId, card);

        if (data.message) {
            reviewMessage.textContent = data.message;
        }
    } catch (error) {
        addPanelMessage(panel, `Contact discovery failed: ${error.message}`);
    }
}

async function loadSponsorContacts(eventId, companyId, card) {
    const panel = getOrCreatePanel(card, "sponsor-contact-panel");
    addPanelMessage(panel, "Loading saved contacts...");

    try {
        const response = await fetch(
            `${API_URL}/${eventId}/sponsors/${companyId}/contacts?user_id=${USER_ID}`
        );

        const data = await readApiResponse(response);
        panel.replaceChildren();

        const heading = document.createElement("h4");
        heading.textContent = "Ranked Contacts";
        panel.appendChild(heading);

        if (!data.contacts?.length) {
            addPanelMessage(panel, "No contacts found for this company.");
            return;
        }

        for (const contact of data.contacts) {
            const contactCard = document.createElement("div");
            contactCard.className = "contact-card";

            const name = document.createElement("h4");
            name.textContent = contact.full_name || contact.email_address;
            contactCard.appendChild(name);

            addText(contactCard, "Email", contact.email_address);
            addText(contactCard, "Role", contact.job_title);
            addText(contactCard, "Department", contact.department);
            addText(contactCard, "Priority", contact.priority_rank);
            addText(contactCard, "Category", contact.contact_category);
            addText(contactCard, "Hunter confidence", contact.confidence);
            addText(
                contactCard,
                "Verification",
                contact.verification_status || "Unverified"
            );
            addText(
                contactCard,
                "Why selected",
                contact.selection_reason
            );

            if (contact.verification_warning) {
                addText(
                    contactCard,
                    "Warning",
                    contact.verification_warning
                );
            }

            addSourceLink(contactCard, contact.source_url, "Contact source");

            if (contact.recommended && contact.can_generate_draft) {
                contactCard.appendChild(createButton(
                    "Generate Email Draft",
                    "button button-primary",
                    () => createSponsorDraft(
                        eventId,
                        companyId,
                        contact,
                        contactCard
                    )
                ));
            } else {
                addPanelMessage(
                    contactCard,
                    "Not recommended for sponsorship outreach."
                );
            }

            panel.appendChild(contactCard);
        }
    } catch (error) {
        panel.replaceChildren();
        addPanelMessage(panel, `Could not load contacts: ${error.message}`);
    }
}


// ---------- Generate and edit an email draft ----------

async function createSponsorDraft(eventId, companyId, contact, contactCard) {
    const panel = getOrCreatePanel(contactCard, "email-draft-panel");
    addPanelMessage(panel, "Generating email draft...");

    try {
        const response = await fetch(
            `${API_URL}/${eventId}/sponsors/${companyId}/contacts/${contact.contact_id}/draft?user_id=${USER_ID}`,
            { method: "POST" }
        );

        const draft = await readApiResponse(response);
        renderEmailDraftEditor(draft, eventId, contactCard, panel);
    } catch (error) {
        panel.replaceChildren();
        addPanelMessage(panel, `Draft generation failed: ${error.message}`);
    }
}

function renderEmailDraftEditor(draft, eventId, card, panel) {
    panel.replaceChildren();

    const heading = document.createElement("h4");
    heading.textContent = `Email draft #${draft.email_id}`;
    panel.appendChild(heading);

    const subjectLabel = document.createElement("label");
    subjectLabel.textContent = "Subject";

    const subjectInput = document.createElement("input");
    subjectInput.type = "text";
    subjectInput.value = draft.subject || "";
    subjectInput.className = "email-subject-input";
    subjectLabel.appendChild(subjectInput);
    panel.appendChild(subjectLabel);

    const bodyLabel = document.createElement("label");
    bodyLabel.textContent = "Email body";

    const bodyInput = document.createElement("textarea");
    bodyInput.rows = 12;
    bodyInput.value = draft.body || "";
    bodyInput.className = "email-body-input";
    bodyLabel.appendChild(bodyInput);
    panel.appendChild(bodyLabel);

    const status = document.createElement("p");
    status.textContent =
        `Status: ${draft.status}. Review the recipient and content before sending.`;
    panel.appendChild(status);

    const saveButton = createButton(
        "Save Draft",
        "button button-secondary",
        saveDraft
    );

    const sendButton = createButton(
        "Approve & Send",
        "button button-primary",
        sendDraft
    );

    // Sending remains disabled until the current text is saved.
    sendButton.disabled = true;

    subjectInput.addEventListener("input", () => {
        sendButton.disabled = true;
        status.textContent = "Draft changed. Save before sending.";
    });

    bodyInput.addEventListener("input", () => {
        sendButton.disabled = true;
        status.textContent = "Draft changed. Save before sending.";
    });

    panel.appendChild(saveButton);
    panel.appendChild(sendButton);

    async function saveDraft() {
        saveButton.disabled = true;
        status.textContent = "Saving draft...";

        try {
            const response = await fetch(
                `${API_URL}/${eventId}/outreach/${draft.email_id}?user_id=${USER_ID}`,
                {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        subject: subjectInput.value,
                        body: bodyInput.value
                    })
                }
            );

            await readApiResponse(response);
            sendButton.disabled = false;
            status.textContent = "Draft saved. Sending is now available.";
        } catch (error) {
            status.textContent = `Could not save draft: ${error.message}`;
        } finally {
            saveButton.disabled = false;
        }
    }

    async function sendDraft() {
        if (sendButton.disabled) return;

        const approved = confirm(
            `Send this email to ${draft.recipient_email}?\n\n` +
            `Subject: ${subjectInput.value}\n\n` +
            `Confirm only after reviewing the full email.`
        );

        if (!approved) return;

        sendButton.disabled = true;
        saveButton.disabled = true;
        status.textContent = "Sending email...";

        try {
            const response = await fetch(
                `${API_URL}/${eventId}/outreach/${draft.email_id}/send?user_id=${USER_ID}`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ confirm_send: true })
                }
            );

            const result = await readApiResponse(response);
            status.textContent = result.message || "SMTP accepted the email.";

            await loadOutreachHistory(eventId, draft.company_id, card);
        } catch (error) {
            status.textContent =
                `Send result needs checking: ${error.message}. ` +
                "Do not immediately retry; check the outreach record first.";
        } finally {
            saveButton.disabled = false;
        }
    }
}


// ---------- Previous event appearances and evidence ----------

async function loadCompanyHistory(eventId, companyId, card) {
    const panel = getOrCreatePanel(card, "company-history-panel");
    addPanelMessage(panel, "Loading sponsor history...");

    try {
        const response = await fetch(
            `${API_URL}/${eventId}/sponsors/${companyId}/history?user_id=${USER_ID}`
        );

        const history = await readApiResponse(response);
        panel.replaceChildren();

        const heading = document.createElement("h4");
        heading.textContent = `History: ${history.company_name}`;
        panel.appendChild(heading);

        const eventsHeading = document.createElement("h5");
        eventsHeading.textContent = "Previous SponsyBot event appearances";
        panel.appendChild(eventsHeading);

        if (!history.previous_events?.length) {
            addPanelMessage(
                panel,
                "No appearances in other events were found in this workspace."
            );
        } else {
            for (const item of history.previous_events) {
                const entry = document.createElement("div");
                entry.className = "history-entry";
                addText(entry, "Event", item.event_name);
                addText(entry, "Event ID", item.event_id);
                addText(entry, "Date", item.event_date);
                addText(entry, "Previous status", item.status);
                addText(entry, "Discovery source", item.discovery_source);
                panel.appendChild(entry);
            }
        }

        const evidenceHeading = document.createElement("h5");
        evidenceHeading.textContent = "Public sponsorship-related research";
        panel.appendChild(evidenceHeading);

        if (!history.sponsorship_evidence?.length) {
            addPanelMessage(
                panel,
                "No research sources classified as sponsorship-related were found. This does not prove the company has never sponsored an event."
            );
        } else {
            for (const item of history.sponsorship_evidence) {
                const entry = document.createElement("div");
                entry.className = "history-entry";
                addText(entry, "Research event", item.research_event_name);
                addText(entry, "Source title", item.source_title);
                addText(entry, "Evidence", item.evidence_snippet);
                addText(entry, "Research type", item.research_type);
                addSourceLink(entry, item.source_url, "Open evidence source");
                panel.appendChild(entry);
            }
        }
    } catch (error) {
        panel.replaceChildren();
        addPanelMessage(panel, `Could not load sponsor history: ${error.message}`);
    }
}


// ---------- Outreach draft/send history ----------

async function loadOutreachHistory(eventId, companyId, card) {
    const panel = getOrCreatePanel(card, "outreach-history-panel");
    addPanelMessage(panel, "Loading outreach history...");

    try {
        const response = await fetch(
            `${API_URL}/${eventId}/outreach?user_id=${USER_ID}`
        );

        const data = await readApiResponse(response);
        const emails = (data.outreach || []).filter(
            item => Number(item.company_id) === Number(companyId)
        );

        panel.replaceChildren();

        const heading = document.createElement("h4");
        heading.textContent = "Email and Follow-up Records";
        panel.appendChild(heading);

        if (!emails.length) {
            addPanelMessage(
                panel,
                "No email drafts or send records are saved for this company yet."
            );
            addPanelMessage(
                panel,
                "Reply detection and follow-up tracking are not implemented yet."
            );
            return;
        }

        for (const email of emails) {
            const entry = document.createElement("div");
            entry.className = "history-entry";

            addText(entry, "Recipient", email.recipient_email);
            addText(entry, "Subject", email.subject);
            addText(entry, "Status", email.status);
            addText(entry, "Created", email.created_at);
            addText(entry, "Approved", email.approved_at);
            addText(entry, "Sent", email.sent_at);
            addText(entry, "Error", email.error_message);

            panel.appendChild(entry);
        }

        addPanelMessage(
            panel,
            "This is stored draft/send history. Automatic reply detection and follow-up events are separate features not yet implemented."
        );
    } catch (error) {
        panel.replaceChildren();
        addPanelMessage(panel, `Could not load outreach history: ${error.message}`);
    }
}


async function apiRequest(url, options = {}) {
    const response = await fetch(url, options);

    let data = {};
    try {
        data = await response.json();
    } catch {
        // The server may return an empty or non-JSON response.
    }

    if (!response.ok) {
        let message = data.detail || `HTTP ${response.status}`;

        if (Array.isArray(message)) {
            message = message
                .map(item => `${item.loc?.join(".") || "field"}: ${item.msg}`)
                .join("; ");
        }

        throw new Error(String(message));
    }

    return data;
}

function showPanel(card, className, titleText) {
    let panel = card.querySelector(`.${className}`);

    if (!panel) {
        panel = document.createElement("section");
        panel.className = className;
        card.appendChild(panel);
    }

    panel.replaceChildren();

    const title = document.createElement("h4");
    title.textContent = titleText;
    panel.appendChild(title);

    return panel;
}


// ---------- Sponsor selection ----------

async function updateSponsorSelection(eventId, companyId, status) {
    try {
        await apiRequest(
            `${API_URL}/${eventId}/sponsors/${companyId}/selection?user_id=${USER_ID}`,
            {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status })
            }
        );

        await loadCandidates(eventId);
    } catch (error) {
        console.error("Failed to update sponsor selection:", error);
        reviewMessage.textContent =
            `Could not update sponsor selection: ${error.message}`;
    }
}


// ---------- Contact discovery and display ----------

async function discoverSponsorContacts(eventId, companyId, card) {
    const panel = showPanel(
        card,
        "contact-results",
        "Discovering business contacts..."
    );

    try {
        const data = await apiRequest(
            `${API_URL}/${eventId}/sponsors/${companyId}/contacts/discover?user_id=${USER_ID}`,
            { method: "POST" }
        );

        renderContacts(
            panel,
            eventId,
            companyId,
            data.contacts || [],
            data.message
        );
    } catch (error) {
        console.error("Contact discovery failed:", error);
        panel.textContent = `Contact discovery failed: ${error.message}`;
    }
}

async function loadSponsorContacts(eventId, companyId, card) {
    const panel = showPanel(
        card,
        "contact-results",
        "Saved business contacts"
    );

    try {
        const data = await apiRequest(
            `${API_URL}/${eventId}/sponsors/${companyId}/contacts?user_id=${USER_ID}`
        );

        renderContacts(
            panel,
            eventId,
            companyId,
            data.contacts || [],
            "Loaded saved contacts from MySQL."
        );
    } catch (error) {
        console.error("Failed to load contacts:", error);
        panel.textContent = `Could not load contacts: ${error.message}`;
    }
}

function renderContacts(
    panel,
    eventId,
    companyId,
    contacts,
    serverMessage = ""
) {
    panel.replaceChildren();

    const heading = document.createElement("h4");
    heading.textContent = `Business Contacts (${contacts.length})`;
    panel.appendChild(heading);

    if (serverMessage) {
        const message = document.createElement("p");
        message.textContent = serverMessage;
        panel.appendChild(message);
    }

    if (!contacts.length) {
        addText(
            panel,
            "Result",
            "No contacts were found. Review the company's official website."
        );
        return;
    }

    const ranked = [...contacts].sort((a, b) => {
        const rankA = a.priority_rank ?? Infinity;
        const rankB = b.priority_rank ?? Infinity;

        if (rankA !== rankB) return rankA - rankB;

        return (b.confidence ?? 0) - (a.confidence ?? 0);
    });

    for (const contact of ranked) {
        const contactCard = document.createElement("article");
        contactCard.className = "contact-card";

        const contactName = document.createElement("h5");
        contactName.textContent =
            contact.full_name || contact.email_address || "Unnamed contact";
        contactCard.appendChild(contactName);

        addText(contactCard, "Email", contact.email_address);
        addText(contactCard, "Job title", contact.job_title);
        addText(contactCard, "Department", contact.department);
        addText(contactCard, "Email type", contact.email_type);
        addText(contactCard, "Hunter confidence", contact.confidence);
        addText(
            contactCard,
            "Verification",
            contact.verification_status || "Not verified"
        );
        addText(
            contactCard,
            "Outreach priority",
            contact.priority_rank == null
                ? "Not recommended"
                : `Tier ${contact.priority_rank}`
        );
        addText(
            contactCard,
            "Contact category",
            contact.contact_category
        );
        addText(
            contactCard,
            "Why selected",
            contact.selection_reason
        );
        addText(
            contactCard,
            "Verification warning",
            contact.verification_warning
        );

        addSourceLink(contactCard, contact.source_url, "View email source");

        const draftButton = createButton(
            "Generate Email Draft",
            "button button-primary",
            () => generateContactDraft(
                eventId,
                companyId,
                contact,
                contactCard
            )
        );

        if (!contact.can_generate_draft || !contact.recommended) {
            draftButton.disabled = true;
            draftButton.title =
                "This contact is not recommended for sponsorship outreach.";
        }

        contactCard.appendChild(draftButton);
        panel.appendChild(contactCard);
    }
}


// ---------- Generate and edit an email draft ----------

async function generateContactDraft(
    eventId,
    companyId,
    contact,
    contactCard
) {
    const panel = showPanel(
        contactCard,
        "draft-panel",
        "Generating email draft..."
    );

    try {
        const data = await apiRequest(
            `${API_URL}/${eventId}/sponsors/${companyId}/contacts/${contact.contact_id}/draft?user_id=${USER_ID}`,
            { method: "POST" }
        );

        renderDraftEditor(panel, eventId, companyId, data);
    } catch (error) {
        console.error("Email draft generation failed:", error);
        panel.textContent = `Draft generation failed: ${error.message}`;
    }
}

function renderDraftEditor(panel, eventId, companyId, draft) {
    panel.replaceChildren();

    const heading = document.createElement("h4");
    heading.textContent = "Review Email Draft";
    panel.appendChild(heading);

    addText(panel, "Recipient", draft.recipient_email);
    addText(panel, "Recipient name", draft.recipient_name);
    addText(panel, "Contact category", draft.contact_category);
    addText(panel, "Selection reason", draft.selection_reason);
    addText(panel, "Verification warning", draft.verification_warning);
    addText(panel, "Draft ID", draft.email_id);
    addText(panel, "Status", draft.status);

    const subjectLabel = document.createElement("label");
    subjectLabel.className = "draft-field";
    subjectLabel.textContent = "Subject";

    const subjectInput = document.createElement("input");
    subjectInput.type = "text";
    subjectInput.value = draft.subject || "";
    subjectInput.required = true;
    subjectInput.maxLength = 500;
    subjectLabel.appendChild(subjectInput);
    panel.appendChild(subjectLabel);

    const bodyLabel = document.createElement("label");
    bodyLabel.className = "draft-field";
    bodyLabel.textContent = "Email body";

    const bodyInput = document.createElement("textarea");
    bodyInput.value = draft.body || "";
    bodyInput.rows = 12;
    bodyInput.required = true;
    bodyLabel.appendChild(bodyInput);
    panel.appendChild(bodyLabel);

    const message = document.createElement("p");
    message.className = "draft-status-message";
    message.setAttribute("role", "status");
    message.setAttribute("aria-live", "polite");
    panel.appendChild(message);

    const actions = document.createElement("div");
    actions.className = "draft-actions";

    const saveButton = createButton(
        "Save Draft",
        "button button-secondary",
        saveDraft
    );

    const sendButton = createButton(
        "Approve & Send Email",
        "button button-primary",
        sendDraft
    );

    actions.appendChild(saveButton);
    actions.appendChild(sendButton);
    panel.appendChild(actions);

    async function persistDraft() {
        const subject = subjectInput.value.trim();
        const body = bodyInput.value.trim();

        if (!subject || !body) {
            throw new Error("Subject and body must not be empty.");
        }

        await apiRequest(
            `${API_URL}/${eventId}/outreach/${draft.email_id}?user_id=${USER_ID}`,
            {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ subject, body })
            }
        );
    }

    async function saveDraft() {
        saveButton.disabled = true;
        message.textContent = "Saving draft...";

        try {
            await persistDraft();
            message.textContent = "Draft saved. It has not been sent.";
        } catch (error) {
            message.textContent = `Could not save draft: ${error.message}`;
        } finally {
            saveButton.disabled = false;
        }
    }

    async function sendDraft() {
        const confirmed = window.confirm(
            `Send this email to ${draft.recipient_email}?\n\n` +
            "Check the recipient, subject, and full email body first."
        );

        if (!confirmed) return;

        sendButton.disabled = true;
        saveButton.disabled = true;
        message.textContent = "Saving the draft before sending...";

        try {
            // Save any edits before attempting to send.
            await persistDraft();

            message.textContent = "Sending email...";

            const result = await apiRequest(
                `${API_URL}/${eventId}/outreach/${draft.email_id}/send?user_id=${USER_ID}`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ confirm_send: true })
                }
            );

            message.textContent =
                `${result.message} Status: ${result.status}.`;

            sendButton.disabled = true;
            saveButton.disabled = true;

            // Refresh the candidate list to display the new sponsor status.
            await loadCandidates(eventId);
        } catch (error) {
            message.textContent =
                `Send operation did not complete successfully: ${error.message}`;

            // Do not automatically retry: the SMTP server may have accepted
            // the message even if the final database update failed.
            sendButton.disabled = false;
            saveButton.disabled = false;
        }
    }
}


// ---------- Email and outreach history ----------

async function loadOutreachHistory(eventId, companyId, card) {
    const panel = showPanel(
        card,
        "outreach-history-panel",
        "Outreach History"
    );

    try {
        const data = await apiRequest(
            `${API_URL}/${eventId}/outreach?user_id=${USER_ID}`
        );

        const history = (data.outreach || []).filter(
            item => Number(item.company_id) === Number(companyId)
        );

        if (!history.length) {
            addText(panel, "History", "No email drafts or send records yet.");
            return;
        }

        const heading = document.createElement("h4");
        heading.textContent = `Outreach History (${history.length})`;
        panel.replaceChildren(heading);

        for (const item of history) {
            const record = document.createElement("details");
            record.className = "outreach-record";

            const summary = document.createElement("summary");
            summary.textContent =
                `${item.status} — ${item.recipient_email} — ${item.subject}`;
            record.appendChild(summary);

            addText(record, "Recipient name", item.recipient_name);
            addText(record, "Created", item.created_at);
            addText(record, "Approved", item.approved_at);
            addText(record, "Sent", item.sent_at);
            addText(record, "Error", item.error_message);
            addText(record, "Subject", item.subject);
            addText(record, "Email body", item.body);

            panel.appendChild(record);
        }
    } catch (error) {
        console.error("Failed to load outreach history:", error);
        panel.textContent = `Could not load outreach history: ${error.message}`;
    }
}


async function loadCandidates(eventId) {
    reviewMessage.textContent = "Loading saved candidates...";
    candidatesContainer.replaceChildren();

    const response = await fetch(
        `${API_URL}/${eventId}/candidates?user_id=${USER_ID}`
    );

    if (!response.ok) {
        throw new Error(`Candidate API returned HTTP ${response.status}`);
    }

    const data = await response.json();

    if (!Array.isArray(data.candidates)) {
        throw new Error("Unexpected candidate API response.");
    }

    renderCandidates(data.candidates);
}

async function openSponsorReview(event) {
    activeSponsorEvent = event;
    reviewSection.hidden = false;
    reviewTitle.textContent = `Sponsors for ${event.event_name}`;
    runDiscoveryButton.disabled = false;

    reviewSection.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });

    try {
        await loadCandidates(event.event_id);
    } catch (error) {
        console.error("Failed to load candidates:", error);
        reviewMessage.textContent =
            "Could not load saved candidates. Check the server.";
    }
}

runDiscoveryButton.addEventListener("click", async () => {
    if (!activeSponsorEvent) return;

    const eventId = activeSponsorEvent.event_id;

    runDiscoveryButton.disabled = true;
    reviewMessage.textContent = "Sponsor discovery is running...";
    candidatesContainer.replaceChildren();

    try {
        const response = await fetch(
            `${API_URL}/${eventId}/discover?user_id=${USER_ID}`,
            { method: "POST" }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(
                typeof data.detail === "string"
                    ? data.detail
                    : `HTTP ${response.status}`
            );
        }

        await loadCandidates(eventId);
    } catch (error) {
        console.error("Sponsor discovery failed:", error);
        reviewMessage.textContent =
            `Discovery failed: ${error.message}. Existing saved candidates have not been removed.`;
    } finally {
        runDiscoveryButton.disabled = false;
    }
});

document.getElementById("closeSponsorReview")
    .addEventListener("click", () => {
        reviewSection.hidden = true;
        activeSponsorEvent = null;
    });

filterButtons.forEach(button => {
    button.addEventListener("click", () => {
        currentFilter = button.dataset.filter;

        filterButtons.forEach(item => {
            item.classList.toggle("active", item === button);
        });

        renderEvents();
    });
});

async function loadEvents() {
    eventsMessage.textContent = "Loading events...";

    try {
        const response = await fetch(`${API_URL}?user_id=${USER_ID}`);

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const data = await response.json();

        if (!Array.isArray(data.events)) {
            throw new Error("Unexpected events API response.");
        }

        allEvents = data.events;
        updateStatistics();
        renderEvents();
    } catch (error) {
        console.error("Failed to load events:", error);

        eventsMessage.textContent =
            "Could not load events. Check that FastAPI is running.";

        tableBody.replaceChildren();
        totalEventsElement.textContent = "—";
        pastEventsElement.textContent = "—";
        upcomingEventsElement.textContent = "—";
    }
}

loadEvents();
