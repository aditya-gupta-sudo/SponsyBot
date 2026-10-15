
const eventForm = document.getElementById("eventForm");
const eventResult = document.getElementById("eventResult");

eventForm.addEventListener("submit", async function (event) {
    event.preventDefault();

    // Collect selected sponsorship requirements.
    const sponsorshipRequirements = Array.from(
        document.querySelectorAll(
            'input[name="sponsorship"]:checked'
        )
    ).map(function (checkbox) {
        return checkbox.value;
    });

    // Collect audience age groups.
    const ageGroups = Array.from(
        document.querySelectorAll(
            'input[name="age_groups"]:checked'
        )
    ).map(function (checkbox) {
        return checkbox.value;
    });

    // Collect audience types.
    const audienceTypes = Array.from(
        document.querySelectorAll(
            'input[name="audience_types"]:checked'
        )
    ).map(function (checkbox) {
        return checkbox.value;
    });

    // Collect audience interests.
    const interests = Array.from(
        document.querySelectorAll(
            'input[name="interests"]:checked'
        )
    ).map(function (checkbox) {
        return checkbox.value;
    });

    // Build the complete event object.
    const eventData = {
        event_name: document.getElementById("eventName").value.trim(),
        college: document.getElementById("college").value.trim(),
        city: document.getElementById("city").value.trim(),
        state: document.getElementById("state").value.trim(),
        event_date: document.getElementById("eventDate").value,

        expected_participants: Number(
            document.getElementById("participants").value
        ),

        event_type: document.getElementById("eventType").value,
        description: document.getElementById("description").value.trim(),

        sponsorship_requirements: sponsorshipRequirements,

        // New audience profile fields.
        age_groups: ageGroups,
        audience_types: audienceTypes,
        interests: interests,

        geographic_reach:
            document.getElementById("geographicReach").value || null,

        spending_profile:
            document.getElementById("spendingProfile").value,

        event_format:
            document.getElementById("eventFormat").value || null
    };

    const submitButton = eventForm.querySelector(
        'button[type="submit"]'
    );

    eventResult.textContent = "Saving event...";
    eventResult.className = "";
    submitButton.disabled = true;

    try {
        // Development only: user ID 1 must exist in MySQL.
        const response = await fetch("/events?user_id=1", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(eventData)
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(
                typeof result.detail === "string"
                    ? result.detail
                    : JSON.stringify(result.detail) ||
                      "The event could not be saved."
            );
        }

        eventResult.textContent =
            `Event "${eventData.event_name}" saved successfully. ` +
            `Event ID: ${result.event_id}`;

        eventResult.className = "success";
        eventForm.reset();

        console.log("Backend response:", result);

    } catch (error) {
        console.error("Event submission failed:", error);

        eventResult.textContent =
            error.message || "Could not connect to the backend.";

        eventResult.className = "error";

    } finally {
        submitButton.disabled = false;
    }
});
