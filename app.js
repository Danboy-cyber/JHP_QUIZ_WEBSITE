
// =====================================================
// SUPABASE CONFIGURATION
// =====================================================

const SUPABASE_URL = "https://quxjvwzdjrmrqjeqirwo.supabase.co";

const SUPABASE_ANON_KEY = "sb_publishable_VXuOzhCkI4W2JjFtlQ0qfg_nYCkuHWo";

const supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_ANON_KEY
);

// =====================================================
// APPLICATION STATE
// =====================================================

let participant = null;
let currentSession = null;
let currentAttempt = null;

let quizQuestions = [];
let currentQuestionIndex = 0;
let currentScoreValue = 0;
const QUESTION_TIME_LIMIT = 20;

let questionTimerInterval = null;
let questionStartTime = 0;
let questionAnswered = false;
let currentQuestionPoints = 0;
let remainingQuestionTime = QUESTION_TIME_LIMIT;
let timerLastTick = 0;
let quizStatusPollInterval = null;
let quizStatus = "waiting";
let questionHasRendered = false;
let quizFinished = false;

let teacherProfile = null;

// Registration mode is either "general" or "jhp".
// The JHP access code is kept only in memory and is never stored in the page.
let registrationMode = "general";
let verifiedJhpAccessCode = "";

// =====================================================
// HELPER FUNCTIONS
// =====================================================

const $ = (id) => document.getElementById(id);

function showMessage(elementId, message, success = false) {

    const element = $(elementId);

    if (!element) return;

    element.textContent = message;

    element.style.color = success
        ? "#16a34a"
        : "#dc2626";
}

function shuffleArray(array) {

    const newArray = [...array];

    for (let i = newArray.length - 1; i > 0; i--) {

        const randomIndex =
            Math.floor(Math.random() * (i + 1));

        [
            newArray[i],
            newArray[randomIndex]
        ] = [
            newArray[randomIndex],
            newArray[i]
        ];

    }

    return newArray;
}

function getParticipantClassType(ageGroup) {

    return ageGroup === "Adult"
        ? "adult"
        : "children";
}

function escapeHTML(value) {

    if (value === null || value === undefined) {
        return "";
    }

    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

// Convert an international phone number to a consistent E.164 value.
// Examples: +1 (415) 555-2671 -> +14155552671
function normalizePhoneNumber(value) {

    const raw = String(value || "").trim();

    // Require the international + prefix; allow common visual separators.
    if (!raw.startsWith("+")) return null;

    const digits = raw.slice(1).replace(/[\s().-]/g, "");

    if (!/^[1-9]\d{7,14}$/.test(digits)) return null;

    return `+${digits}`;
}



// =====================================================
// PARTICIPANT LOGIN HELPERS
// =====================================================

function ensureParticipantLoginCard() {

    let card = $("participantLoginCard");

    if (card) return card;

    const registrationCard = $("registrationCard");
    if (!registrationCard) return null;

    card = document.createElement("div");
    card.id = "participantLoginCard";
    card.className = registrationCard.className || "teacher-card hidden";
    card.classList.add("hidden");

    card.innerHTML = `
        <h2>Participant Login</h2>
        <p>This phone number is already registered. Enter it below to continue.</p>

        <div class="form-group">
            <label for="loginPhoneNumber">Registered Phone Number</label>
            <input
                type="tel"
                id="loginPhoneNumber"
                placeholder="+2348012345678"
                autocomplete="tel"
                required
            >
        </div>

        <button class="primary-btn" id="participantLoginBtn" type="button">
            Continue
        </button>

        <button class="secondary-btn" id="backToRegistrationBtn" type="button">
            Back to Registration
        </button>

        <p id="participantLoginMessage" role="status" aria-live="polite"></p>
    `;

    registrationCard.insertAdjacentElement("afterend", card);

    $("participantLoginBtn").addEventListener("click", loginParticipant);

    $("backToRegistrationBtn").addEventListener("click", () => {
        card.classList.add("hidden");
        registrationCard.classList.remove("hidden");
        showMessage("registerMessage", "");
    });

    return card;
}


function showParticipantLogin(phoneNumber = "") {

    const loginCard = ensureParticipantLoginCard();

    if (!loginCard) {
        showMessage(
            "registerMessage",
            "This phone number is already registered. Please refresh the page and try again."
        );
        return;
    }

    $("registrationCard")?.classList.add("hidden");
    $("gamePinCard")?.classList.add("hidden");

    loginCard.classList.remove("hidden");

    if ($("loginPhoneNumber")) {
        $("loginPhoneNumber").value = phoneNumber;
    }

    showMessage("participantLoginMessage", "");

    $("loginPhoneNumber")?.focus();
}


async function loginParticipant() {

    const phoneInput =
        $("loginPhoneNumber")?.value.trim() || "";

    const phoneNumber =
        normalizePhoneNumber(phoneInput);

    const loginButton =
        $("participantLoginBtn");

    if (!phoneNumber) {

        showMessage(
            "participantLoginMessage",
            "Enter a valid international phone number, including + and your country code."
        );

        $("loginPhoneNumber")?.focus();

        return;
    }

    if (loginButton) {
        loginButton.disabled = true;
        loginButton.textContent = "Checking...";
    }

    showMessage("participantLoginMessage", "");

    try {

        const { data, error } = await supabaseClient
            .from("participants")
            .select("*")
            .eq("phone_number", phoneNumber)
            .maybeSingle();

        if (error) {

            console.error("PARTICIPANT LOGIN ERROR:", error);

            showMessage(
                "participantLoginMessage",
                "Unable to verify this phone number. Please try again."
            );

            return;
        }

        if (!data) {

            showMessage(
                "participantLoginMessage",
                "No participant account was found with this phone number. Please check the number or register."
            );

            return;
        }

        if (
            registrationMode === "jhp" &&
            data.parish !== "Jesus Highplace"
        ) {
            showMessage(
                "participantLoginMessage",
                "This phone number is not registered as a Jesus Highplace participant."
            );
            return;
        }

        participant = data;

        $("participantLoginCard")?.classList.add("hidden");
        $("registrationCard")?.classList.add("hidden");
        $("gamePinCard")?.classList.remove("hidden");

        showMessage(
            "pinMessage",
            `Welcome back, ${participant.nickname || participant.full_name}. Enter your Game PIN to continue.`,
            true
        );

    } catch (error) {

        console.error("PARTICIPANT LOGIN ERROR:", error);

        showMessage(
            "participantLoginMessage",
            "An unexpected error occurred. Please try again."
        );

    } finally {

        if (loginButton) {
            loginButton.disabled = false;
            loginButton.textContent = "Continue";
        }
    }
}



// =====================================================
// NAVIGATION
// =====================================================

function showPage(view) {

    const pages = {
        home: "homePage",
        play: "playPage",
        jhp: "jhpPage",
        leaderboard: "leaderboardPage",
        teacher: "teacherPage"
    };

    document.querySelectorAll(".page")
        .forEach(page => {

            page.classList.remove(
                "active-page"
            );

        });

    const selectedPage = $(pages[view]);

    if (selectedPage) {

        selectedPage.classList.add(
            "active-page"
        );

    }

    document.querySelectorAll(".nav-link")
        .forEach(button => {

            button.classList.remove("active");

            if (button.dataset.view === view) {

                button.classList.add("active");

            }

        });

    $("navbar")?.classList.remove("show");

    if (view === "leaderboard") {
        loadLeaderboard();
    }

    window.scrollTo({
        top: 0,
        behavior: "smooth"
    });

}

document.querySelectorAll(".nav-link")
    .forEach(button => {

        button.addEventListener(
            "click",
            () => {

                if (button.dataset.view === "play") {
                    registrationMode = "general";
                    verifiedJhpAccessCode = "";
                    $("parishFormGroup")?.classList.remove("hidden");
                    if ($("rp")) $("rp").value = "";
                }

                showPage(
                    button.dataset.view
                );

            }
        );

    });

$("mobileMenuBtn")?.addEventListener(
    "click",
    () => {

        $("navbar")?.classList.toggle(
            "show"
        );

    }
);

$("logoHome")?.addEventListener(
    "click",
    event => {

        event.preventDefault();

        showPage("home");

    }
);

$("startQuizBtn")?.addEventListener(
    "click",
    () => {
        registrationMode = "general";
        verifiedJhpAccessCode = "";
        $("parishFormGroup")?.classList.remove("hidden");
        if ($("rp")) $("rp").value = "";
        showPage("play");
    }
);

$("viewLeaderboardBtn")?.addEventListener(
    "click",
    () => showPage("leaderboard")
);



// =====================================================
// JHP ACCESS CODE VERIFICATION
// =====================================================

$("verifyJhpAccessBtn")?.addEventListener(
    "click",
    async () => {

        const code =
            $("jhpAccessCodeInput")?.value.trim() || "";

        const button =
            $("verifyJhpAccessBtn");

        if (!code) {
            showMessage(
                "jhpAccessMessage",
                "Please enter the JHP access code."
            );
            return;
        }

        button.disabled = true;
        button.textContent = "Verifying...";

        showMessage("jhpAccessMessage", "");

        try {

            const { data, error } =
                await supabaseClient.rpc(
                    "verify_jhp_access_code",
                    {
                        p_code: code
                    }
                );

            if (error) {
                console.error("JHP ACCESS ERROR:", error);
                showMessage(
                    "jhpAccessMessage",
                    "Unable to verify the access code. Please try again."
                );
                return;
            }

            if (data !== true) {
                showMessage(
                    "jhpAccessMessage",
                    "Incorrect JHP access code. Please check and try again."
                );
                return;
            }

            registrationMode = "jhp";
            verifiedJhpAccessCode = code;

            // The parish is automatically assigned to Jesus Highplace.
            if ($("rp")) $("rp").value = "Jesus Highplace";
            $("parishFormGroup")?.classList.add("hidden");

            $("jhpAccessCodeInput").value = "";
            showMessage("jhpAccessMessage", "Access granted. Complete your registration.", true);
            showPage("play");

        } catch (error) {
            console.error("JHP ACCESS VERIFICATION ERROR:", error);
            showMessage("jhpAccessMessage", "An unexpected error occurred. Please try again.");
        } finally {
            button.disabled = false;
            button.textContent = "Verify Access Code";
        }

    }
);

// =====================================================
// PARTICIPANT REGISTRATION
// =====================================================

$("registerBtn")?.addEventListener(
    "click",
    async () => {

        const fullName = $("rn").value.trim();
        const nickname = $("rnick").value.trim().replace(/\s+/g, " ");
        const parish = registrationMode === "jhp"
            ? "Jesus Highplace"
            : $("rp").value;
        const gender = $("rg").value;
        const ageGroup = $("rc").value;
        const phoneInput = $("rx").value.trim();

        const phoneNumber =
            normalizePhoneNumber(phoneInput);

        if (
            !fullName ||
            !nickname ||
            !parish ||
            !gender ||
            !ageGroup ||
            !phoneInput
        ) {

            showMessage(
                "registerMessage",
                "Please complete all required fields, including your nickname and phone number."
            );

            return;
        }

        if (!phoneNumber) {

            showMessage(
                "registerMessage",
                "Enter a valid international phone number, including + and your country code. Example: +2348012345678."
            );

            $("rx").focus();

            return;
        }

        if (nickname.length < 2 || nickname.length > 30) {
            showMessage(
                "registerMessage",
                "Your nickname must be between 2 and 30 characters."
            );
            $("rnick").focus();
            return;
        }

        if (registrationMode === "jhp" && !verifiedJhpAccessCode) {
            showMessage(
                "registerMessage",
                "Please verify the JHP access code before registering."
            );
            showPage("jhp");
            return;
        }

        const classType =
            getParticipantClassType(ageGroup);

        const registerButton =
            $("registerBtn");

        registerButton.disabled = true;
        registerButton.textContent = "Checking phone number...";

        showMessage("registerMessage", "");

        try {

            // Check whether this phone number already exists.
            const {
                data: existingParticipant,
                error: lookupError
            } = await supabaseClient
                .from("participants")
                .select("id")
                .eq("phone_number", phoneNumber)
                .limit(1)
                .maybeSingle();

            if (lookupError) {

                console.error("PHONE LOOKUP ERROR:", lookupError);

                showMessage(
                    "registerMessage",
                    "Unable to verify this phone number. Please try again."
                );

                return;
            }

            // Existing participant: redirect to login.
            if (existingParticipant) {

                // In JHP mode, do not let a participant from another parish
                // use this protected registration route.
                const { data: existingAccount, error: existingAccountError } =
                    await supabaseClient
                        .from("participants")
                        .select("id,parish")
                        .eq("phone_number", phoneNumber)
                        .maybeSingle();

                if (existingAccountError) {
                    showMessage("registerMessage", "Unable to verify the existing participant account.");
                    return;
                }

                if (
                    registrationMode === "jhp" &&
                    existingAccount?.parish !== "Jesus Highplace"
                ) {
                    showMessage(
                        "registerMessage",
                        "This phone number is already registered under another parish."
                    );
                    return;
                }

                showParticipantLogin(phoneNumber);
                return;
            }

            // Nicknames are unique regardless of letter casing.
            const { data: existingNickname, error: nicknameLookupError } =
                await supabaseClient
                    .from("participants")
                    .select("id")
                    .ilike("nickname", nickname.replace(/[\%_]/g, "\\$&"))
                    .limit(1)
                    .maybeSingle();

            if (nicknameLookupError) {
                console.error("NICKNAME LOOKUP ERROR:", nicknameLookupError);
                showMessage("registerMessage", "Unable to verify this nickname. Please try again.");
                return;
            }

            if (existingNickname) {
                showMessage("registerMessage", "That nickname is already in use. Please choose another one.");
                $("rnick").focus();
                return;
            }

            registerButton.textContent = "Registering...";

            let data;
            let error;

            if (registrationMode === "jhp") {
                // The database RPC re-checks the access code and inserts the
                // JHP participant. The browser cannot authorize a JHP insert alone.
                const result = await supabaseClient.rpc(
                    "register_jhp_participant",
                    {
                        p_access_code: verifiedJhpAccessCode,
                        p_full_name: fullName,
                        p_nickname: nickname,
                        p_gender: gender,
                        p_age_group: ageGroup,
                        p_phone_number: phoneNumber,
                        p_class_type: classType
                    }
                );

                data = result.data;
                error = result.error;
            } else {
                const result = await supabaseClient
                    .from("participants")
                    .insert({
                        full_name: fullName,
                        nickname,
                        parish,
                        gender,
                        age_group: ageGroup,
                        phone_number: phoneNumber,
                        additional_info: null,
                        class_type: classType
                    })
                    .select()
                    .single();

                data = result.data;
                error = result.error;
            }

            if (error) {

                console.error(
                    "PARTICIPANT REGISTRATION ERROR:",
                    error
                );

                if (error.code === "23505") {

                    // Check whether the phone number was registered in the
                    // meantime. Otherwise the nickname is already taken.
                    const { data: phoneMatch } = await supabaseClient
                        .from("participants")
                        .select("id")
                        .eq("phone_number", phoneNumber)
                        .maybeSingle();

                    if (phoneMatch) {
                        showParticipantLogin(phoneNumber);
                    } else {
                        showMessage(
                            "registerMessage",
                            "That nickname is already in use. Please choose another one."
                        );
                    }

                } else if (error.code === "23514") {

                    showMessage(
                        "registerMessage",
                        "The phone number format is invalid. Use an international number such as +2348012345678."
                    );

                } else {

                    showMessage(
                        "registerMessage",
                        `Unable to register: ${error.message}`
                    );

                }

                return;
            }

            participant = data;
            verifiedJhpAccessCode = "";

            $("registrationCard").classList.add("hidden");
            $("gamePinCard").classList.remove("hidden");

            showMessage(
                "registerMessage",
                "Registration successful.",
                true
            );

        } catch (error) {

            console.error("REGISTRATION ERROR:", error);

            showMessage(
                "registerMessage",
                "An unexpected error occurred. Please try again."
            );

        } finally {

            registerButton.disabled = false;
            registerButton.textContent = "Continue to Quiz";

        }
    }
);




// =====================================================
// JOIN QUIZ WITH GAME PIN
// =====================================================

$("joinQuizBtn")?.addEventListener(
    "click",
    async () => {

        const gamePin =
            $("pn").value.trim();

        if (!participant) {

            showMessage(
                "pinMessage",
                "Please register or log in first."
            );

            return;
        }

        if (
            registrationMode === "jhp" &&
            participant.parish !== "Jesus Highplace"
        ) {
            showMessage(
                "pinMessage",
                "Only registered Jesus Highplace participants can continue through the JHP entry page."
            );
            return;
        }

        if (!gamePin) {

            showMessage(
                "pinMessage",
                "Please enter a Game PIN."
            );

            return;
        }

        const {
            data: session,
            error
        } = await supabaseClient
            .from("quiz_sessions")
            .select("*")
            .eq("game_pin", gamePin)
            .eq("is_active", true)
            .single();

        if (error || !session) {

            console.error(error);

            showMessage(
                "pinMessage",
                "Invalid or inactive Game PIN."
            );

            return;
        }

        // Confirm that the participant is entering
        // the correct quiz category.
        if (
            session.class_type !==
            participant.class_type
        ) {

            showMessage(
                "pinMessage",
                `This Game PIN is for the ${session.class_type} quiz.`
            );

            return;
        }

        if (session.status === "ended") {

            showMessage(
                "pinMessage",
                "This quiz has already ended."
            );

            return;
        }

        // =================================================
        // CHECK WHETHER PARTICIPANT ALREADY COMPLETED QUIZ
        // =================================================

        const {
            data: completedAttempt,
            error: completedAttemptError
        } = await supabaseClient
            .from("quiz_attempts")
            .select("id, score, status")
            .eq("participant_id", participant.id)
            .eq("session_id", session.id)
            .eq("status", "completed")
            .limit(1)
            .maybeSingle();

        if (completedAttemptError) {

            console.error(
                "COMPLETED QUIZ CHECK ERROR:",
                completedAttemptError
            );

            showMessage(
                "pinMessage",
                "Unable to verify your previous quiz attempt. Please try again."
            );

            return;
        }

        // Prevent a participant from taking
        // the same completed quiz again.
        if (completedAttempt) {

            showMessage(
                "pinMessage",
                `You have already completed this quiz. Your saved score was ${Number(completedAttempt.score || 0)} out of 1000. You cannot take the same quiz again.`
            );

            return;
        }

        currentSession = session;

        quizStatus =
            session.status || "waiting";

        await startQuiz();

    }
);



// =====================================================
// START QUIZ
// =====================================================

async function startQuiz() {

    const {
        data: questions,
        error
    } =
        await supabaseClient
            .from("questions")
            .select("*")
            .eq(
                "class_type",
                currentSession.class_type
            );

    if (error) {

        console.error(error);

        showMessage(
            "pinMessage",
            "Unable to load quiz questions."
        );

        return;

    }

    if (!questions || questions.length === 0) {

        showMessage(
            "pinMessage",
            "No questions have been created for this quiz yet."
        );

        return;

    }

    quizQuestions =
        shuffleArray(questions)
            .map(question => {

                const answers =
                    question.options.map(
                        (text, index) => ({

                            text,

                            originalIndex: index

                        })
                    );

                return {

                    ...question,

                    shuffledOptions:
                        shuffleArray(answers)

                };

            });

    currentQuestionIndex = 0;

    currentScoreValue = 0;

    const {
        data: attempt,
        error: attemptError
    } =
        await supabaseClient
            .from("quiz_attempts")
            .insert({
                participant_id:
                    participant.id,

                session_id:
                    currentSession.id,

                score: 0,

                total_questions:
                    quizQuestions.length,

                status: "in_progress"

            })
            .select()
            .single();

    if (attemptError) {

        console.error(attemptError);

        showMessage(
            "pinMessage",
            "Unable to start your quiz."
        );

        return;

    }

    currentAttempt = attempt;

    $("gamePinCard")
        .classList.add("hidden");

    $("quizArea")
        .classList.remove("hidden");

    $("quizSessionTitle").textContent =
        currentSession.title;

    $("currentScore").textContent = "0";

    questionHasRendered = false;
    quizFinished = false;

    showQuizStatusNotice(
        "Waiting for your teacher to start the quiz...",
        true
    );

    startQuizStatusPolling();

    await applyQuizSessionStatus(quizStatus);

}

// =====================================================
// DISPLAY QUESTION
// =====================================================

function renderQuestion() {

    clearInterval(questionTimerInterval);

    questionAnswered = false;
    questionHasRendered = true;
    remainingQuestionTime = QUESTION_TIME_LIMIT;
    currentQuestionPoints = 0;

    const question =
        quizQuestions[currentQuestionIndex];

    const totalQuestions =
        quizQuestions.length;

    $("questionNumber").textContent =
        `QUESTION ${currentQuestionIndex + 1} OF ${totalQuestions}`;

    $("questionProgress").textContent =
        `Question ${currentQuestionIndex + 1} of ${totalQuestions}`;

    $("questionText").textContent =
        question.question;

    const progress =
        (currentQuestionIndex / totalQuestions) * 100;

    $("quizProgressFill").style.width =
        `${progress}%`;

    const colors = [
        "quiz-red",
        "quiz-blue",
        "quiz-yellow",
        "quiz-green"
    ];

    $("quizOptions").innerHTML = "";

    question.shuffledOptions.forEach((option, index) => {

        const button =
            document.createElement("button");

        button.className =
            `quiz-option ${colors[index]}`;

        const letter =
            String.fromCharCode(65 + index);

        const letterSpan =
            document.createElement("span");

        letterSpan.className = "option-letter";
        letterSpan.textContent = letter;

        button.appendChild(letterSpan);

        button.appendChild(
            document.createTextNode(option.text)
        );

        button.addEventListener("click", () => {

            answerQuestion(option, button);

        });

        $("quizOptions").appendChild(button);

    });

    if (quizStatus === "open") {
        startQuestionTimer();
    }

}

// =====================================================
// ANSWER QUESTION
// =====================================================

async function answerQuestion(
    selectedOption,
    selectedButton,
    timedOut = false
) {

    if (
        questionAnswered ||
        quizStatus !== "open" ||
        quizFinished
    ) {
        return;
    }

    questionAnswered = true;

    clearInterval(questionTimerInterval);
    questionTimerInterval = null;

    const question =
        quizQuestions[currentQuestionIndex];

    const allButtons =
        document.querySelectorAll(".quiz-option");

    allButtons.forEach(button => {
        button.disabled = true;
    });

    const isCorrect =
        !timedOut &&
        selectedOption !== null &&
        selectedOption.originalIndex ===
            question.correct_answer;

    let earnedPoints = 0;

    if (isCorrect) {

        const maximumPoints =
            1000 / quizQuestions.length;

        earnedPoints =
            maximumPoints *
            (remainingQuestionTime / QUESTION_TIME_LIMIT);

    }

    currentQuestionPoints = earnedPoints;
    currentScoreValue += earnedPoints;

    if (selectedButton && isCorrect) {

        selectedButton.classList.add(
            "correct-answer"
        );

    } else if (selectedButton) {

        selectedButton.classList.add(
            "wrong-answer"
        );

    }

    allButtons.forEach((button, index) => {

        const option =
            question.shuffledOptions[index];

        if (
            option.originalIndex ===
            question.correct_answer

        ) {

            button.classList.add(
                "correct-answer"
            );

        }

    });

    $("currentScore").textContent =
        Math.round(currentScoreValue);

    const scoreMessage =
        document.createElement("div");

    scoreMessage.className = "speed-score";

    if (timedOut) {

        scoreMessage.textContent =
            "Time's up! You earned 0 points.";

    } else if (isCorrect) {

        scoreMessage.textContent =
            `Correct! +${Math.round(earnedPoints)} points`;

    } else {

        scoreMessage.textContent =
            "Wrong answer! 0 points.";

    }

    $("quizOptions").appendChild(scoreMessage);

    const { error: answerError } =
        await supabaseClient
            .from("attempt_answers")
            .insert({

                attempt_id:
                    currentAttempt.id,

                question_id:
                    question.id,

                selected_answer:
                    timedOut ? -1 :
                    selectedOption.originalIndex,

                is_correct:
                    isCorrect

            });

    if (answerError) {

        console.error(
            "ANSWER SAVE ERROR:",
            answerError
        );

    }

    const { error: scoreError } =
        await supabaseClient
            .from("quiz_attempts")
            .update({

                score:
                    Math.round(currentScoreValue)

            })
            .eq(
                "id",
                currentAttempt.id
            );

    if (scoreError) {

        console.error(
            "SCORE UPDATE ERROR:",
            scoreError
        );

    }

    setTimeout(() => {

        if (quizFinished || quizStatus === "ended") {
            return;
        }

        currentQuestionIndex++;

        if (
            currentQuestionIndex >=
            quizQuestions.length
        ) {

            completeQuiz();

        } else {

            questionHasRendered = false;

            if (quizStatus === "open") {
                renderQuestion();
            } else {
                showQuizStatusNotice(
                    "The quiz is paused. Please wait...",
                    true
                );
            }

        }

    }, 1500);

}

// =====================================================
// COMPLETE QUIZ
// =====================================================

async function completeQuiz() {

    if (quizFinished) return;

    quizFinished = true;

    clearInterval(questionTimerInterval);
    clearInterval(quizStatusPollInterval);

    const finalScore = Math.min(
        1000,
        Math.round(currentScoreValue)
    );

    const { error } =
        await supabaseClient
            .from("quiz_attempts")
            .update({

                score: finalScore,

                status: "completed",

                completed_at:
                    new Date().toISOString()

            })
            .eq(
                "id",
                currentAttempt.id
            );

    if (error) {
        console.error(error);
    }

    $("quizProgressFill").style.width =
        "100%";

    $("quizArea")
        .classList.add("hidden");

    $("quizCompleteArea")
        .classList.remove("hidden");

    $("finalScore").innerHTML = `
        ${finalScore}
        <small>
            OUT OF 1000
        </small>
    `;

    $("finalScoreMessage").textContent =
        `Great job, ${participant.nickname || participant.full_name}! Your score has been saved.`;

}

// =====================================================
// VIEW LEADERBOARD
// =====================================================

$("viewResultsLeaderboardBtn")
    ?.addEventListener(
        "click",
        () => {

            $("quizCompleteArea")
                .classList.add("hidden");

            showPage("leaderboard");

        }
    );

// =====================================================
// LEADERBOARD
// =====================================================


async function loadLeaderboard() {

    const { data: attempts, error } = await supabaseClient
        .from("quiz_attempts")
        .select(`
            id,
            score,
            status,
            participants (
                id,
                nickname,
                full_name,
                parish
            )
        `)
        .in("status", ["in_progress", "completed"]);

    if (error) {
        console.error("LEADERBOARD ERROR:", error);

        $("generalLeaderboard").innerHTML = `
            <div class="empty-state">
                Unable to load leaderboard.
            </div>
        `;

        return;
    }

    const playerScores = {};

    (attempts || []).forEach(attempt => {

        const player = attempt.participants;

        if (!player) return;

        if (!playerScores[player.id]) {

            playerScores[player.id] = {
                id: player.id,
                name: player.nickname || player.full_name,
                parish: player.parish || "Unknown parish",
                score: 0
            };

        }

        playerScores[player.id].score +=
            Number(attempt.score || 0);

    });

    const sortedPlayers = Object.values(playerScores)
        .sort((a, b) =>
            b.score - a.score ||
            a.name.localeCompare(b.name)
        );

    renderIndividualLeaderboard(sortedPlayers);

    // Calculate parish rankings.
    const parishScores = {};

    sortedPlayers.forEach(player => {

        const parish = player.parish;

        parishScores[parish] =
            (parishScores[parish] || 0) + player.score;

    });

    const sortedParishes = Object.entries(parishScores)
        .map(([parish, score]) => ({
            parish,
            score
        }))
        .sort((a, b) => b.score - a.score);

    renderParishLeaderboard(sortedParishes);

}



// =====================================================
// LIVE LEADERBOARD REALTIME
// =====================================================

let leaderboardChannel = null;

function startLeaderboardRealtime() {

    if (leaderboardChannel) return;

    leaderboardChannel = supabaseClient
        .channel("jhp-live-leaderboard")

        .on(
            "postgres_changes",
            {
                event: "*",
                schema: "public",
                table: "quiz_attempts"
            },
            () => {

                console.log("Leaderboard score changed.");

                loadLeaderboard();

            }
        )

        .subscribe(status => {

            console.log(
                "Leaderboard realtime status:",
                status
            );

            if (status === "SUBSCRIBED") {
                loadLeaderboard();
            }

        });

}




// =====================================================
// RENDER INDIVIDUAL LEADERBOARD
// =====================================================

function renderIndividualLeaderboard(players) {

    const container =
        $("generalLeaderboard");

    if (!container) return;

    if (!players.length) {

        container.innerHTML = `
            <div class="empty-state">
                No completed quiz attempts yet.
            </div>
        `;

        return;

    }

    container.innerHTML = players
        .map((player, index) => {

            const rank = index + 1;

            let medal = "";

            if (rank === 1) medal = "🥇";
            else if (rank === 2) medal = "🥈";
            else if (rank === 3) medal = "🥉";
            else medal = rank;

            return `
                <div class="leaderboard-item">

                    <div class="leaderboard-rank">
                        ${medal}
                    </div>

                    <div class="leaderboard-player">

                        <strong>
                            ${escapeHTML(player.name)}
                        </strong>

                        <small>
                            ${escapeHTML(player.parish)}
                        </small>

                    </div>

                    <div class="leaderboard-score">
                        ${Math.round(player.score)}
                    </div>

                </div>
            `;

        })
        .join("");

}

// =====================================================
// RENDER PARISH LEADERBOARD
// =====================================================

function renderParishLeaderboard(parishes) {

    const container =
        $("parishLeaderboard");

    if (!container) return;

    if (!parishes.length) {

        container.innerHTML = `
            <div class="empty-state">
                No parish scores available yet.
            </div>
        `;

        return;

    }

    container.innerHTML = parishes
        .map((parish, index) => {

            const rank = index + 1;

            let medal = "";

            if (rank === 1) medal = "🥇";
            else if (rank === 2) medal = "🥈";
            else if (rank === 3) medal = "🥉";
            else medal = rank;

            return `
                <div class="leaderboard-item">

                    <div class="leaderboard-rank">
                        ${medal}
                    </div>

                    <div class="leaderboard-player">

                        <strong>
                            ${escapeHTML(parish.parish)}
                        </strong>

                    </div>

                    <div class="leaderboard-score">
                        ${Math.round(parish.score)}
                    </div>

                </div>
            `;

        })
        .join("");

}



// =====================================================
// QUIZ TIMER
// =====================================================

function startQuestionTimer() {

    clearInterval(questionTimerInterval);

    if (
        questionAnswered ||
        quizStatus !== "open" ||
        quizFinished
    ) {
        return;
    }

    questionStartTime = Date.now();
    timerLastTick = questionStartTime;

    updateQuestionTimerDisplay();

    questionTimerInterval = setInterval(() => {

        if (
            questionAnswered ||
            quizStatus !== "open" ||
            quizFinished
        ) {
            clearInterval(questionTimerInterval);
            return;
        }

        const elapsed =
            (Date.now() - questionStartTime) / 1000;

        remainingQuestionTime = Math.max(
            0,
            QUESTION_TIME_LIMIT - elapsed
        );

        updateQuestionTimerDisplay();

        if (remainingQuestionTime <= 0) {

            clearInterval(questionTimerInterval);

            answerQuestion(
                null,
                null,
                true
            );

        }

    }, 100);

}

function updateQuestionTimerDisplay() {

    const seconds = Math.ceil(
        remainingQuestionTime
    );

    if ($("questionTimer")) {
        $("questionTimer").textContent =
            seconds;
    }

    if ($("timerProgress")) {

        const percentage =
            (remainingQuestionTime /
                QUESTION_TIME_LIMIT) * 100;

        $("timerProgress").style.width =
            `${percentage}%`;

    }

    if ($("questionTimer")) {

        $("questionTimer").classList.toggle(
            "timer-warning",
            remainingQuestionTime <= 5
        );

    }

}

// =====================================================
// QUIZ SESSION STATUS
// =====================================================

function showQuizStatusNotice(message, show = true) {

    let notice =
        $("quizStatusNotice");

    if (!notice) {

        notice = document.createElement("div");

        notice.id = "quizStatusNotice";
        notice.className = "quiz-status-notice";

        $("quizArea")?.prepend(notice);

    }

    notice.textContent = message;

    notice.classList.toggle(
        "hidden",
        !show
    );

}

function startQuizStatusPolling() {

    clearInterval(quizStatusPollInterval);

    quizStatusPollInterval = setInterval(
        async () => {

            if (
                !currentSession ||
                quizFinished
            ) {
                clearInterval(quizStatusPollInterval);
                return;
            }

            const {
                data,
                error
            } = await supabaseClient
                .from("quiz_sessions")
                .select("status,is_active")
                .eq("id", currentSession.id)
                .single();

            if (error) {

                console.error(
                    "QUIZ STATUS POLLING ERROR:",
                    error
                );

                return;

            }

            if (!data) return;

            if (
                data.is_active === false ||
                data.status === "ended"
            ) {

                await applyQuizSessionStatus("ended");

                return;

            }

            if (data.status !== quizStatus) {

                await applyQuizSessionStatus(
                    data.status
                );

            }

        },
        2000
    );

}

async function applyQuizSessionStatus(status) {

    if (quizFinished) return;

    quizStatus = status;

    if (status === "waiting") {

        clearInterval(questionTimerInterval);

        showQuizStatusNotice(
            "Waiting for your teacher to start the quiz...",
            true
        );

        $("quizOptions").innerHTML = "";

        if ($("questionText")) {
            $("questionText").textContent =
                "Your quiz will begin when your teacher starts the session.";
        }

        return;

    }

    if (status === "paused") {

        clearInterval(questionTimerInterval);

        showQuizStatusNotice(
            "The quiz is paused by your teacher. Please wait...",
            true
        );

        return;

    }

    if (status === "open") {

        showQuizStatusNotice("", false);

        if (!questionHasRendered) {

            renderQuestion();

        } else if (!questionAnswered) {

            startQuestionTimer();

        }

        return;

    }

    if (status === "ended") {

        clearInterval(questionTimerInterval);
        clearInterval(quizStatusPollInterval);

        showQuizStatusNotice(
            "The teacher has ended this quiz session.",
            true
        );

        await completeQuiz();

    }

}



// =====================================================
// TEACHER AUTHENTICATION
// =====================================================

$("teacherLoginBtn")?.addEventListener(
    "click",
    async () => {

        const email =
            $("teacherEmail").value.trim();

        const password =
            $("pw").value;

        if (!email || !password) {

            showMessage(
                "teacherMessage",
                "Enter your email address and password."
            );

            return;

        }

        const loginButton =
            $("teacherLoginBtn");

        loginButton.disabled = true;
        loginButton.textContent = "Signing in...";

        showMessage("teacherMessage", "");

        try {

            const {
                data,
                error
            } = await supabaseClient.auth
                .signInWithPassword({

                    email,
                    password

                });

            if (error) {

                console.error(
                    "TEACHER LOGIN ERROR:",
                    error
                );

                showMessage(
                    "teacherMessage",
                    error.message
                );

                return;

            }

            await loadTeacherProfile(
                data.user
            );

        } catch (error) {

            console.error(error);

            showMessage(
                "teacherMessage",
                "Unable to sign in. Please try again."
            );

        } finally {

            loginButton.disabled = false;
            loginButton.textContent = "Sign In";

        }

    }
);

$("togglePassword")?.addEventListener(
    "click",
    () => {

        const passwordInput =
            $("pw");

        if (!passwordInput) return;

        passwordInput.type =
            passwordInput.type === "password"
                ? "text"
                : "password";

    }
);

// =====================================================
// LOAD TEACHER PROFILE
// =====================================================

async function loadTeacherProfile(user) {

    const {
        data: profile,
        error
    } = await supabaseClient
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .single();

    if (error || !profile) {

        console.error(
            "TEACHER PROFILE ERROR:",
            error
        );

        showMessage(
            "teacherMessage",
            "Teacher profile not found."
        );

        await supabaseClient.auth.signOut();

        return;

    }

    if (profile.role !== "teacher") {

        showMessage(
            "teacherMessage",
            "You do not have permission to access the teacher dashboard."
        );

        await supabaseClient.auth.signOut();

        return;

    }

    teacherProfile = profile;

    $("teacherLogin")
        .classList.add("hidden");

    $("teacherDashboard")
        .classList.remove("hidden");

    $("teacherName").textContent =
        profile.full_name || user.email;

    $("teacherClassType").textContent =
        `Managing: ${
            profile.class_type === "adult"
                ? "Adult Quiz"
                : "Children Quiz"
        }`;

    loadDashboardTab("sessions");

}

// =====================================================
// TEACHER LOGOUT
// =====================================================

$("teacherLogoutBtn")?.addEventListener(
    "click",
    async () => {

        await supabaseClient.auth.signOut();

        teacherProfile = null;

        $("teacherDashboard")
            .classList.add("hidden");

        $("teacherLogin")
            .classList.remove("hidden");

        $("pw").value = "";

        showMessage(
            "teacherMessage",
            "You have been logged out.",
            true
        );

    }
);

// =====================================================
// TEACHER DASHBOARD TABS
// =====================================================

document.querySelectorAll("[data-tab]")
    .forEach(button => {

        button.addEventListener(
            "click",
            () => {

                document.querySelectorAll("[data-tab]")
                    .forEach(tab => {
                        tab.classList.remove("active-tab");
                    });

                button.classList.add("active-tab");

                loadDashboardTab(
                    button.dataset.tab
                );

            }
        );

    });



  // =====================================================
// TEACHER DASHBOARD TAB CONTROL
// =====================================================

// let liveLeaderboardRefreshInterval = null;

// function loadDashboardTab(tab) {

//     if (!teacherProfile) return;

//     // Stop refreshing when leaving the Live Leaderboard tab.
//     clearInterval(liveLeaderboardRefreshInterval);
//     liveLeaderboardRefreshInterval = null;

//     if (tab === "sessions") {
//         renderSessionsDashboard();
//     }

//     if (tab === "questions") {
//         renderQuestionsDashboard();
//     }

//     if (tab === "participants") {
//         renderParticipantsDashboard();
//     }

//     if (tab === "liveLeaderboard") {
//         renderLiveLeaderboardDashboard();
//     }

// }

let liveLeaderboardRefreshInterval = null;
let activeDashboardTab = null;

function loadDashboardTab(tab) {

    if (!teacherProfile) return;

    activeDashboardTab = tab;

    clearInterval(liveLeaderboardRefreshInterval);
    liveLeaderboardRefreshInterval = null;

    if (tab === "sessions") {
        renderSessionsDashboard();
    }

    else if (tab === "questions") {
        renderQuestionsDashboard();
    }

    else if (tab === "participants") {
        renderParticipantsDashboard();
    }

    else if (tab === "liveLeaderboard") {
        renderLiveLeaderboardDashboard();
    }

    else if (tab === "analytics") {
        renderAnswerAnalyticsDashboard();
    }

}

async function renderLiveLeaderboardDashboard() {

    const dashboard = $("dashboardContent");

    if (!dashboard) return;

    dashboard.innerHTML = `
        <div class="teacher-card live-leaderboard-card">

            <h2>Live Leaderboard</h2>

            <p>
                Participants' scores and rankings update automatically.
            </p>

            <div class="live-ranking-note">
                <span class="live-ranking-dot"></span>
                Live score updates
            </div>

            <div id="liveLeaderboardList">
                Loading live scores...
            </div>

        </div>
    `;

    await loadLiveLeaderboardRows();

    // Refresh scores every 2 seconds while this tab is open.
    liveLeaderboardRefreshInterval = setInterval(() => {
        loadLiveLeaderboardRows();
    }, 2000);

}

async function loadLiveLeaderboardRows() {

    const container = $("liveLeaderboardList");

    if (!container || !teacherProfile) return;

    const { data: attempts, error } = await supabaseClient
        .from("quiz_attempts")
        .select(`
            score,
            status,
            participants!inner (
                id,
                nickname,
                full_name,
                parish,
                class_type
            )
        `)
        .eq("participants.class_type", teacherProfile.class_type)
        .in("status", ["in_progress", "completed"]);

    if (error) {

        console.error("LIVE LEADERBOARD ERROR:", error);

        container.innerHTML = `
            <div class="empty-state">
                Unable to load live scores: ${escapeHTML(error.message)}
            </div>
        `;

        return;
    }

    const playerScores = {};

    (attempts || []).forEach(attempt => {

        const player = attempt.participants;

        if (!player) return;

        if (!playerScores[player.id]) {

            playerScores[player.id] = {
                name: player.nickname || player.full_name,
                parish: player.parish,
                score: 0,
                status: attempt.status
            };

        }

        playerScores[player.id].score += Number(attempt.score || 0);

        if (attempt.status === "in_progress") {
            playerScores[player.id].status = "in_progress";
        }

    });

    const players = Object.values(playerScores)
        .sort((a, b) => b.score - a.score);

    if (!players.length) {

        container.innerHTML = `
            <div class="empty-state">
                No participants have started a quiz yet.
            </div>
        `;

        return;
    }

    container.innerHTML = players.map((player, index) => {

        const rank = index + 1;

        const medal =
            rank === 1 ? "🥇" :
            rank === 2 ? "🥈" :
            rank === 3 ? "🥉" :
            rank;

        return `
            <div class="leaderboard-item">

                <div class="leaderboard-rank">
                    ${medal}
                </div>

                <div class="leaderboard-player">

                    <strong>
                        ${escapeHTML(player.name)}
                    </strong>

                    <small>
                        ${escapeHTML(player.parish)}
                    </small>

                    <small>
                        ${player.status === "in_progress"
                            ? "Playing"
                            : "Completed"}
                    </small>

                </div>

                <div class="leaderboard-score">
                    ${Math.round(player.score)}
                </div>

            </div>
        `;

    }).join("");

}




// =====================================================
// END OF PART 2
// =====================================================

// =====================================================
// QUIZ SESSIONS DASHBOARD
// =====================================================

async function renderSessionsDashboard() {

    $("dashboardContent").innerHTML = `

        <div class="teacher-card">

            <h2>Create Quiz Session</h2>

            <div class="form-group">

                <label>
                    Quiz Title
                </label>

                <input
                    type="text"
                    id="sessionTitle"
                    placeholder="Example: Sunday School Quiz"
                >

            </div>

            <div class="form-group">

                <label>
                    Game PIN
                </label>

                <input
                    type="text"
                    id="sessionPin"
                    maxlength="6"
                    inputmode="numeric"
                    placeholder="Example: 123456"
                >

            </div>

            <button
                class="primary-btn"
                id="createSessionBtn"
                type="button"
            >
                Create Quiz Session
            </button>

        </div>

        <div class="teacher-card">

            <h2>My Quiz Sessions</h2>

            <div id="sessionsList">
                Loading sessions...
            </div>

        </div>

    `;

    $("createSessionBtn")
        .addEventListener(
            "click",
            createQuizSession
        );

    loadTeacherSessions();

}

async function createQuizSession() {

    const title =
        $("sessionTitle")
            .value
            .trim();

    const gamePin =
        $("sessionPin")
            .value
            .trim();

    if (
        !title ||
        !gamePin
    ) {

        alert(
            "Please enter a quiz title and Game PIN."
        );

        return;

    }

    if (
        !/^\d{4,6}$/.test(
            gamePin
        )
    ) {

        alert(
            "Game PIN must contain 4 to 6 numbers."
        );

        return;

    }

    const {
        data: authData,
        error: authError
    } =
        await supabaseClient.auth
            .getUser();

    if (
        authError ||
        !authData.user
    ) {

        alert(
            "Your login session has expired."
        );

        return;

    }

    const { error } =
        await supabaseClient
            .from("quiz_sessions")
            .insert({

                title,

                category:
                    teacherProfile.class_type,

                pin:
                    gamePin,

                game_pin:
                    gamePin,

                class_type:
                    teacherProfile.class_type,

                created_by:
                    authData.user.id,

                is_active:
                    true,

                status:
                    "waiting"

            });

    if (error) {

        console.error("QUIZ SESSION ERROR:", error);

        alert(
            "Unable to create quiz session: " +
            error.message
        );

        return;

    }

    $("sessionTitle").value = "";

    $("sessionPin").value = "";

    loadTeacherSessions();

}

// =====================================================
// TEACHER SESSION CONTROLS
// =====================================================

async function updateQuizSessionStatus(sessionId, newStatus) {

    const allowedStatuses = [
        "waiting",
        "open",
        "paused",
        "ended"
    ];

    if (!allowedStatuses.includes(newStatus)) {
        alert("Invalid quiz status.");
        return;
    }

    const updateData = {
        status: newStatus
    };

    // Keep the session joinable while waiting, running or paused.
    // Close it only when the teacher ends it.
    if (newStatus === "ended") {
        updateData.is_active = false;
    } else {
        updateData.is_active = true;
    }

    const { error } =
        await supabaseClient
            .from("quiz_sessions")
            .update(updateData)
            .eq("id", sessionId)
            .eq("class_type", teacherProfile.class_type);

    if (error) {

        console.error("SESSION STATUS UPDATE ERROR:", error);

        alert(
            "Unable to update quiz status: " +
            error.message
        );

        return;

    }

    await loadTeacherSessions();

}

async function loadTeacherSessions() {

    const {
        data,
        error
    } =
        await supabaseClient
            .from("quiz_sessions")
            .select("*")
            .eq(
                "class_type",
                teacherProfile.class_type
            )
            .order(
                "created_at",
                {
                    ascending: false
                }
            );

    const container =
        $("sessionsList");

    if (!container) return;

    if (error) {

        console.error(error);

        container.innerHTML = `
            <div class="empty-state">
                Unable to load quiz sessions.
            </div>
        `;

        return;

    }

    if (!data || !data.length) {

        container.innerHTML = `
            <div class="empty-state">
                No quiz sessions created yet.
            </div>
        `;

        return;

    }

    container.innerHTML =
        data.map(
            session => {

                const status =
                    session.status || "waiting";

                let controls = "";

                if (status === "waiting") {

                    controls = `
                        <button
                            class="primary-btn session-action"
                            data-id="${session.id}"
                            data-status="open"
                            type="button"
                        >
                            Start Quiz
                        </button>
                    `;

                } else if (status === "open") {

                    controls = `
                        <button
                            class="session-action"
                            data-id="${session.id}"
                            data-status="paused"
                            type="button"
                        >
                            Pause Quiz
                        </button>

                        <button
                            class="session-action"
                            data-id="${session.id}"
                            data-status="ended"
                            type="button"
                        >
                            Stop Quiz
                        </button>
                    `;

                } else if (status === "paused") {

                    controls = `
                        <button
                            class="primary-btn session-action"
                            data-id="${session.id}"
                            data-status="open"
                            type="button"
                        >
                            Resume Quiz
                        </button>

                        <button
                            class="session-action"
                            data-id="${session.id}"
                            data-status="ended"
                            type="button"
                        >
                            Stop Quiz
                        </button>
                    `;

                } else {

                    controls = `
                        <span class="session-ended">
                            Quiz Ended
                        </span>
                    `;

                }

                return `

                    <div class="session-row">

                        <div>

                            <strong>
                                ${escapeHTML(session.title)}
                            </strong>

                            <p>
                                Status:
                                ${escapeHTML(status.toUpperCase())}
                            </p>

                        </div>

                        <span class="session-pin">
                            ${escapeHTML(session.game_pin)}
                        </span>

                        <div class="session-controls">
                            ${controls}
                        </div>

                    </div>

                `;

            }
        ).join("");

    container.querySelectorAll(".session-action")
        .forEach(button => {

            button.addEventListener("click", async () => {

                const sessionId = button.dataset.id;
                const newStatus = button.dataset.status;

                const actionNames = {
                    open: "start",
                    paused: "pause",
                    ended: "stop"
                };

                const confirmed = confirm(
                    `Are you sure you want to ${actionNames[newStatus]} this quiz?`
                );

                if (!confirmed) return;

                button.disabled = true;

                await updateQuizSessionStatus(
                    sessionId,
                    newStatus
                );

            });

        });
}


// =====================================================
// QUESTIONS DASHBOARD
// =====================================================

async function renderQuestionsDashboard() {

    $("dashboardContent").innerHTML = `

        <div class="teacher-card">

            <h2>Add Quiz Question</h2>

            <div class="form-group">

                <label>
                    Question
                </label>

                <textarea
                    id="newQuestion"
                    placeholder="Enter your Bible question"
                ></textarea>

            </div>

            <div class="form-group">

                <label>
                    Option A
                </label>

                <input
                    type="text"
                    id="optionA"
                >

            </div>

            <div class="form-group">

                <label>
                    Option B
                </label>

                <input
                    type="text"
                    id="optionB"
                >

            </div>

            <div class="form-group">

                <label>
                    Option C
                </label>

                <input
                    type="text"
                    id="optionC"
                >

            </div>

            <div class="form-group">

                <label>
                    Option D
                </label>

                <input
                    type="text"
                    id="optionD"
                >

            </div>

            <div class="form-group">

                <label>
                    Correct Answer
                </label>

                <select id="correctAnswer">

                    <option value="0">
                        Option A
                    </option>

                    <option value="1">
                        Option B
                    </option>

                    <option value="2">
                        Option C
                    </option>

                    <option value="3">
                        Option D
                    </option>

                </select>

            </div>

            <button
                class="primary-btn"
                id="addQuestionBtn"
                type="button"
            >
                Add Question
            </button>

        </div>

        <div class="teacher-card">

            <h2>My Questions</h2>

            <div id="questionsList">
                Loading questions...
            </div>

        </div>

    `;

    $("addQuestionBtn")
        .addEventListener(
            "click",
            addQuestion
        );

    loadTeacherQuestions();

}

async function addQuestion() {

    const question =
        $("newQuestion")
            .value
            .trim();

    const options = [

        $("optionA").value.trim(),

        $("optionB").value.trim(),

        $("optionC").value.trim(),

        $("optionD").value.trim()

    ];

    const correctAnswer =
        Number(
            $("correctAnswer").value
        );

    if (
        !question ||
        options.some(
            option => !option
        )
    ) {

        alert(
            "Please complete the question and all four answers."
        );

        return;

    }

    const {
        data: authData,
        error: authError
    } =
        await supabaseClient.auth
            .getUser();

    if (
        authError ||
        !authData.user
    ) {

        alert(
            "Your login session has expired."
        );

        return;

    }

    const { error } =
        await supabaseClient
            .from("questions")
            .insert({

                question,

                options,

                correct_answer:
                    correctAnswer,

                category:
                    teacherProfile.class_type,

                class_type:
                    teacherProfile.class_type,

                created_by:
                    authData.user.id

            });

    if (error) {

        console.error("QUESTION SAVE ERROR:", error);

        alert(
            "Unable to save question: " +
            error.message
        );

        return;

    }

    $("newQuestion").value = "";
    $("optionA").value = "";
    $("optionB").value = "";
    $("optionC").value = "";
    $("optionD").value = "";

    alert("Question added successfully.");

    loadTeacherQuestions();

}

// =====================================================
// LOAD TEACHER QUESTIONS
// =====================================================

async function loadTeacherQuestions() {

    const container =
        $("questionsList");

    if (!container) return;

    const {
        data,
        error
    } =
        await supabaseClient
            .from("questions")
            .select("*")
            .eq(
                "class_type",
                teacherProfile.class_type
            )
            .order(
                "created_at",
                {
                    ascending: false
                }
            );

    if (error) {

        console.error(error);

        container.innerHTML = `
            <div class="empty-state">
                Unable to load questions.
            </div>
        `;

        return;

    }

    if (!data || !data.length) {

        container.innerHTML = `
            <div class="empty-state">
                No questions have been added yet.
            </div>
        `;

        return;

    }

    container.innerHTML =
        data.map(
            (question, index) => {

                const options =
                    Array.isArray(question.options)
                        ? question.options
                        : [];

                return `

                    <div class="question-management-card">

                        <div class="question-management-header">

                            <strong>
                                Question ${index + 1}
                            </strong>

                            <button
                                class="delete-question-btn"
                                data-id="${question.id}"
                                type="button"
                            >
                                Delete
                            </button>

                        </div>

                        <p>
                            ${escapeHTML(question.question)}
                        </p>

                        <div class="question-management-options">

                            ${options.map(
                                (option, optionIndex) => `
                                    <p>
                                        ${String.fromCharCode(65 + optionIndex)}.
                                        ${escapeHTML(option)}
                                    </p>
                                `
                            ).join("")}

                        </div>

                    </div>

                `;

            }
        ).join("");

    container.querySelectorAll(".delete-question-btn")
        .forEach(button => {

            button.addEventListener(
                "click",
                async () => {

                    const confirmed = confirm(
                        "Are you sure you want to delete this question?"
                    );

                    if (!confirmed) return;

                    const { error } =
                        await supabaseClient
                            .from("questions")
                            .delete()
                            .eq(
                                "id",
                                button.dataset.id
                            )
                            .eq(
                                "class_type",
                                teacherProfile.class_type
                            );

                    if (error) {

                        console.error(error);

                        alert(
                            "Unable to delete question: " +
                            error.message
                        );

                        return;

                    }

                    loadTeacherQuestions();

                }
            );

        });

}

// =====================================================
// END OF PART 3
// =====================================================

async function addQuestion() {

    const question =
        $("newQuestion")
            .value
            .trim();

    const options = [

        $("optionA").value.trim(),

        $("optionB").value.trim(),

        $("optionC").value.trim(),

        $("optionD").value.trim()

    ];

    const correctAnswer =
        Number(
            $("correctAnswer").value
        );

    if (
        !question ||
        options.some(
            option => !option
        )
    ) {

        alert(
            "Please complete the question and all four answers."
        );

        return;

    }

    const {
        data: authData,
        error: authError
    } =
        await supabaseClient.auth
            .getUser();

    if (
        authError ||
        !authData.user
    ) {

        alert(
            "Your login session has expired."
        );

        return;

    }

    const { error } =
        await supabaseClient
            .from("questions")
            .insert({

                question,

                options,

                correct_answer:
                    correctAnswer,

                category:
                    teacherProfile.class_type,

                class_type:
                    teacherProfile.class_type,

                created_by:
                    authData.user.id

            });

    if (error) {

        console.error("QUESTION SAVE ERROR:", error);

        alert(
            "Unable to save question: " +
            error.message
        );

        return;

    }

    renderQuestionsDashboard();

}

// =====================================================
// LOAD TEACHER QUESTIONS
// =====================================================

async function loadTeacherQuestions() {

    const {
        data,
        error
    } =
        await supabaseClient
            .from("questions")
            .select("*")
            .eq(
                "class_type",
                teacherProfile.class_type
            )
            .order(
                "created_at",
                {
                    ascending: false
                }
            );

    const container =
        $("questionsList");

    if (error) {

        console.error(error);

        container.innerHTML = `
            <div class="empty-state">
                Unable to load questions.
            </div>
        `;

        return;

    }

    if (!data || !data.length) {

        container.innerHTML = `
            <div class="empty-state">
                No questions created yet.
            </div>
        `;

        return;

    }

    container.innerHTML =
        data.map(
            (question, index) => `

                <div class="question-row">

                    <strong>
                        ${index + 1}.
                        ${escapeHTML(
                            question.question
                        )}
                    </strong>

                    <button
                        class="delete-question"
                        data-id="${question.id}"
                        type="button"
                    >
                        Delete
                    </button>

                </div>

            `
        ).join("");

    document.querySelectorAll(
        ".delete-question"
    ).forEach(
        button => {

            button.addEventListener(
                "click",
                async () => {

                    if (
                        !confirm(
                            "Delete this question?"
                        )
                    ) {

                        return;

                    }

                    const { error } =
                        await supabaseClient
                            .from("questions")
                            .delete()
                            .eq(
                                "id",
                                button.dataset.id
                            );

                    if (error) {

                        console.error(error);

                        alert(
                            "Unable to delete the question."
                        );

                        return;

                    }

                    loadTeacherQuestions();

                }
            );

        }
    );

}



// =====================================================
// ANSWER ANALYTICS DASHBOARD
// =====================================================

async function renderAnswerAnalyticsDashboard() {

    if (!teacherProfile) return;

    $("dashboardContent").innerHTML = `

        <div class="teacher-card">

            <h2>Answer Analytics</h2>

            <p>
                View the actual answers selected by participants
                for each quiz question.
            </p>

            <div class="form-group">

                <label for="analyticsQuestionSelect">
                    Select Question
                </label>

                <select id="analyticsQuestionSelect">

                    <option value="">
                        Loading questions...
                    </option>

                </select>

            </div>

            <div id="optionDistributionChart">

                <div class="empty-state">
                    Select a question to view answer statistics.
                </div>

            </div>

        </div>

    `;

    const select = $("analyticsQuestionSelect");

    const { data: questions, error } = await supabaseClient
        .from("questions")
        .select("id, question, options")
        .eq("class_type", teacherProfile.class_type)
        .order("created_at", { ascending: false });

    if (error) {

        console.error("ANALYTICS QUESTION ERROR:", error);

        select.innerHTML = `
            <option value="">Unable to load questions</option>
        `;

        return;
    }

    if (!questions || questions.length === 0) {

        select.innerHTML = `
            <option value="">No questions available</option>
        `;

        $("optionDistributionChart").innerHTML = `
            <div class="empty-state">
                No questions have been created yet.
            </div>
        `;

        return;
    }

    select.innerHTML = questions.map(question => `

        <option value="${escapeHTML(question.id)}">
            ${escapeHTML(question.question)}
        </option>

    `).join("");

    select.addEventListener("change", () => {

        loadOptionDistribution(select.value);

    });

    await loadOptionDistribution(select.value);

}


// =====================================================
// LOAD ACTUAL ANSWER DISTRIBUTION
// =====================================================

async function loadOptionDistribution(questionId) {

    const chart = $("optionDistributionChart");

    if (!chart || !questionId || !teacherProfile) return;

    chart.innerHTML = `
        <div class="empty-state">
            Loading participant answers...
        </div>
    `;

    // Get the question and its available options.
    const { data: question, error: questionError } =
        await supabaseClient
            .from("questions")
            .select("id, question, options")
            .eq("id", questionId)
            .eq("class_type", teacherProfile.class_type)
            .single();

    if (questionError || !question) {

        console.error("QUESTION LOAD ERROR:", questionError);

        chart.innerHTML = `
            <div class="empty-state">
                Unable to load question.
            </div>
        `;

        return;
    }

    // Get attempts belonging to participants in this teacher's class.
    const { data: attempts, error: attemptsError } =
        await supabaseClient
            .from("quiz_attempts")
            .select(`
                id,
                participants!inner (
                    class_type
                )
            `)
            .eq(
                "participants.class_type",
                teacherProfile.class_type
            );

    if (attemptsError) {

        console.error("ATTEMPT LOAD ERROR:", attemptsError);

        chart.innerHTML = `
            <div class="empty-state">
                Unable to load participant attempts.
            </div>
        `;

        return;
    }

    const attemptIds = (attempts || []).map(
        attempt => attempt.id
    );

    let answers = [];

    if (attemptIds.length > 0) {

        const { data, error } = await supabaseClient
            .from("attempt_answers")
            .select("selected_answer")
            .eq("question_id", questionId)
            .in("attempt_id", attemptIds);

        if (error) {

            console.error("ANSWER FETCH ERROR:", error);

            chart.innerHTML = `
                <div class="empty-state">
                    Unable to load saved answers.
                    Check your Supabase permissions.
                </div>
            `;

            return;
        }

        answers = data || [];

    }

    // Count selections using the original option indexes
    // saved by answerQuestion() in your existing JavaScript.
    const options = Array.isArray(question.options)
        ? question.options
        : [];

    const counts = options.map((option, index) => {

        const count = answers.filter(answer =>

            Number(answer.selected_answer) === index

        ).length;

        return {
            label: `Option ${String.fromCharCode(65 + index)}`,
            answer: option,
            count
        };

    });

    const unanswered = answers.filter(answer =>

        Number(answer.selected_answer) === -1

    ).length;

    const totalAnswered = answers.length - unanswered;

    const maxCount = Math.max(
        1,
        ...counts.map(item => item.count)
    );

    chart.innerHTML = `

        <div class="option-chart-summary">

            <strong>${totalAnswered}</strong>

            <span>Total submitted answers</span>

        </div>

        <div class="option-chart-list">

            ${counts.map(item => {

                const percentage =
                    (item.count / maxCount) * 100;

                return `

                    <div class="option-chart-row">

                        <div class="option-chart-label">

                            <span>
                                <strong>${item.label}:</strong>
                                ${escapeHTML(item.answer)}
                            </span>

                            <strong>
                                ${item.count}
                            </strong>

                        </div>

                        <div class="option-chart-track">

                            <div
                                class="option-chart-bar"
                                style="width: ${percentage}%"
                            ></div>

                        </div>

                    </div>

                `;

            }).join("")}

        </div>

        <div class="analytics-footer">

            <p>
                Total responses: <strong>${answers.length}</strong>
            </p>

            <p>
                Unanswered / Timed out:
                <strong>${unanswered}</strong>
            </p>

        </div>

    `;

}


// =====================================================
// LIVE ANSWER ANALYTICS
// =====================================================

let analyticsChannel = null;

function startAnswerAnalyticsRealtime() {

    if (analyticsChannel) return;

    analyticsChannel = supabaseClient
        .channel("jhp-answer-analytics")

        .on(
            "postgres_changes",
            {
                event: "INSERT",
                schema: "public",
                table: "attempt_answers"
            },
            () => {

                if (activeDashboardTab !== "analytics") {
                    return;
                }

                const select = $("analyticsQuestionSelect");

                if (select && select.value) {
                    loadOptionDistribution(select.value);
                }

            }
        )

        .subscribe(status => {

            console.log(
                "Answer analytics realtime status:",
                status
            );

        });

}




// =====================================================
// PARTICIPANTS DASHBOARD
// =====================================================

let teacherParticipantsCache = [];

async function renderParticipantsDashboard() {

    if (!teacherProfile) return;

    $("dashboardContent").innerHTML = `
        <div class="teacher-card">
            <h2>Registered Participants</h2>
            <p>Search participants by full name, nickname, parish, or phone number. Teachers can remove participants from their own quiz class.</p>
            <div class="form-group">
                <label for="participantSearch">Search participants</label>
                <input type="search" id="participantSearch" placeholder="Search full name, nickname, parish, or phone">
            </div>
            <button class="secondary-btn" id="refreshParticipantsBtn" type="button">Refresh List</button>
            <div id="participantsList">Loading participants...</div>
        </div>
        <div class="teacher-card">
            <h2>Participants & Current Scores</h2>
            <p>Monitor quiz attempts and scores for your class.</p>
            <div id="participantScoresList">Loading scores...</div>
        </div>
    `;

    $("participantSearch").addEventListener("input", renderParticipantsList);
    $("refreshParticipantsBtn").addEventListener("click", loadTeacherParticipants);
    await loadTeacherParticipants();
    await loadTeacherParticipantScores();
}

async function loadTeacherParticipantScores() {

    const container = $("participantScoresList");
    if (!container || !teacherProfile) return;

    const { data, error } = await supabaseClient
        .from("quiz_attempts")
        .select(`
            score,
            total_questions,
            status,
            participants (full_name, nickname, parish, class_type),
            quiz_sessions (title, class_type)
        `);

    if (error) {
        console.error("LOAD PARTICIPANT SCORES ERROR:", error);
        container.innerHTML = `<div class="empty-state">Unable to load participant scores.</div>`;
        return;
    }

    const attempts = (data || []).filter(attempt =>
        attempt.participants &&
        attempt.participants.class_type === teacherProfile.class_type
    );

    if (!attempts.length) {
        container.innerHTML = `<div class="empty-state">No participants have started a quiz yet.</div>`;
        return;
    }

    container.innerHTML = attempts.map(attempt => `
        <div class="participant-row">
            <div>
                <strong>${escapeHTML(attempt.participants.full_name)}</strong>
                <p>Nickname: ${escapeHTML(attempt.participants.nickname || "Not set")}</p>
                <p>${escapeHTML(attempt.participants.parish)} • ${escapeHTML(attempt.quiz_sessions?.title || "Quiz")}</p>
            </div>
            <div>
                <strong class="leaderboard-score">${Number(attempt.score || 0)} / 1000</strong>
                <p>${attempt.status === "completed" ? "Completed" : "In Progress"}</p>
            </div>
        </div>
    `).join("");
}

async function loadTeacherParticipants() {

    const list = $("participantsList");
    if (!list || !teacherProfile) return;

    list.textContent = "Loading participants...";

    const { data, error } = await supabaseClient
        .from("participants")
        .select("id,full_name,nickname,parish,gender,age_group,class_type,phone_number,created_at")
        .eq("class_type", teacherProfile.class_type)
        .order("created_at", { ascending: false });

    if (error) {
        console.error("LOAD PARTICIPANTS ERROR:", error);
        list.innerHTML = `<div class="empty-state">Unable to load participants: ${escapeHTML(error.message)}</div>`;
        return;
    }

    teacherParticipantsCache = data || [];
    renderParticipantsList();
}

function renderParticipantsList() {

    const list = $("participantsList");
    if (!list) return;

    const search = ($("participantSearch")?.value || "").trim().toLowerCase();
    const filtered = teacherParticipantsCache.filter(person => {
        const haystack = [
            person.full_name,
            person.nickname,
            person.parish,
            person.phone_number,
            person.age_group
        ].join(" ").toLowerCase();
        return haystack.includes(search);
    });

    if (!filtered.length) {
        list.innerHTML = `<div class="empty-state">${teacherParticipantsCache.length ? "No participants match your search." : "No participants are registered for this class yet."}</div>`;
        return;
    }

    list.innerHTML = filtered.map(person => `
        <div class="participant-row">
            <div class="participant-details">
                <strong>Full name: ${escapeHTML(person.full_name)}</strong>
                <p>Nickname: <strong>${escapeHTML(person.nickname || "Not set")}</strong></p>
                <p>${escapeHTML(person.parish)} • ${escapeHTML(person.age_group || "")}</p>
                <p>Phone / Student ID: <strong>${escapeHTML(person.phone_number || "Not provided")}</strong></p>
            </div>
            <button class="delete-question delete-participant-btn" data-id="${escapeHTML(person.id)}" type="button">Delete</button>
        </div>
    `).join("");

    list.querySelectorAll(".delete-participant-btn").forEach(button => {
        button.addEventListener("click", () => deleteParticipant(button.dataset.id));
    });
}

async function deleteParticipant(participantId) {

    const person = teacherParticipantsCache.find(item => item.id === participantId);
    if (!person || !teacherProfile) return;

    const confirmed = confirm(
        `Delete ${person.full_name} (${person.phone_number || "no phone number"})?\n\nThis removes the participant record. Depending on your database foreign-key settings, related quiz attempts may also be deleted.`
    );
    if (!confirmed) return;

    const { error } = await supabaseClient
        .from("participants")
        .delete()
        .eq("id", participantId)
        .eq("class_type", teacherProfile.class_type);

    if (error) {
        console.error("DELETE PARTICIPANT ERROR:", error);
        alert(`Unable to delete this participant: ${error.message}`);
        return;
    }

    await loadTeacherParticipants();
    await loadLeaderboard();
}


// =====================================================
// CHECK EXISTING TEACHER LOGIN
// =====================================================

async function checkExistingTeacherLogin() {

    const {
        data,
        error
    } =
        await supabaseClient.auth
            .getUser();

    if (error) {

        console.error(error);

        return;

    }

    if (data.user) {

        await loadTeacherProfile(
            data.user
        );

    }

}

// =====================================================
// INITIALIZE APPLICATION
// =====================================================


// If the participant login card already exists in the HTML,
// attach its event handlers.
if ($("participantLoginCard")) {

    $("participantLoginBtn")?.addEventListener(
        "click",
        loginParticipant
    );

    $("backToRegistrationBtn")?.addEventListener(
        "click",
        () => {

            $("participantLoginCard")?.classList.add("hidden");

            $("registrationCard")?.classList.remove("hidden");

            showMessage("registerMessage", "");

        }
    );

}





function showQuizStatusNotice(message, visible = true) {

    if (!$("quizArea")) return;

    let notice = $("quizStatusNotice");

    if (!notice) {
        notice = document.createElement("div");
        notice.id = "quizStatusNotice";
        notice.className = "quiz-status-notice";
        const area = $("quizArea");
        area.insertBefore(notice, area.firstChild);
    }

    notice.textContent = message;
    notice.style.display = visible ? "block" : "none";

}

function startQuizStatusPolling() {

    clearInterval(quizStatusPollInterval);

    quizStatusPollInterval = setInterval(async () => {

        if (!currentSession || quizFinished) return;

        const { data, error } = await supabaseClient
            .from("quiz_sessions")
            .select("status,is_active")
            .eq("id", currentSession.id)
            .single();

        if (error) {
            console.error("QUIZ STATUS CHECK ERROR:", error);
            return;
        }

        await applyQuizSessionStatus(data.status || "waiting");

    }, 1500);

}

async function applyQuizSessionStatus(newStatus) {

    if (!newStatus || quizFinished) return;

    const previousStatus = quizStatus;
    quizStatus = newStatus;
    currentSession.status = newStatus;

    if (newStatus === "waiting") {

        clearInterval(questionTimerInterval);
        showQuizStatusNotice("Waiting for your teacher to start the quiz...", true);
        return;

    }

    if (newStatus === "paused") {

        pauseQuestionTimer();
        showQuizStatusNotice("The teacher has paused the quiz. Please wait...", true);
        return;

    }

    if (newStatus === "ended") {

        clearInterval(questionTimerInterval);
        showQuizStatusNotice("The teacher has ended this quiz. Your current score is being saved...", true);
        await completeQuiz();
        return;

    }

    if (newStatus === "open") {

        showQuizStatusNotice("", false);

        if (!questionHasRendered) {
            renderQuestion();
        } else if (!questionAnswered && !questionTimerInterval) {
            startQuestionTimer(false);
        }

    }

}

function pauseQuestionTimer() {

    if (questionTimerInterval) {
        clearInterval(questionTimerInterval);
        questionTimerInterval = null;
    }

}

function startQuestionTimer(resetTime = true) {

    clearInterval(questionTimerInterval);

    if (resetTime) {
        remainingQuestionTime = QUESTION_TIME_LIMIT;
    }

    if (quizStatus !== "open" || questionAnswered || quizFinished) {
        return;
    }

    timerLastTick = Date.now();

    const timerDisplay = $("questionTimer");
    const timerProgress = $("timerProgress");

    function updateTimer() {

        if (questionAnswered || quizStatus !== "open" || quizFinished) {
            clearInterval(questionTimerInterval);
            questionTimerInterval = null;
            return;
        }

        const now = Date.now();
        const elapsed = (now - timerLastTick) / 1000;
        timerLastTick = now;

        remainingQuestionTime = Math.max(
            0,
            remainingQuestionTime - elapsed
        );

        if (timerDisplay) {
            timerDisplay.textContent = Math.ceil(remainingQuestionTime);
        }

        const percentage =
            (remainingQuestionTime / QUESTION_TIME_LIMIT) * 100;

        if (timerProgress) {
            timerProgress.style.width = `${percentage}%`;
        }

        if (remainingQuestionTime <= 5) {

            timerDisplay?.classList.add("timer-warning");
            timerProgress?.classList.add("timer-warning");

        } else {

            timerDisplay?.classList.remove("timer-warning");
            timerProgress?.classList.remove("timer-warning");

        }

        if (remainingQuestionTime <= 0) {

            clearInterval(questionTimerInterval);
            questionTimerInterval = null;
            answerQuestion(null, null, true);

        }

    }

    if (timerDisplay) {
        timerDisplay.textContent = Math.ceil(remainingQuestionTime);
    }

    if (timerProgress) {
        timerProgress.style.width = `${(remainingQuestionTime / QUESTION_TIME_LIMIT) * 100}%`;
    }

    updateTimer();

    questionTimerInterval = setInterval(updateTimer, 100);

}



// =====================================================
// APPLICATION INITIALIZATION
// =====================================================

checkExistingTeacherLogin();

// Load initial leaderboard.
loadLeaderboard();

// Start live leaderboard updates.
startLeaderboardRealtime();

// Start live answer analytics updates.
startAnswerAnalyticsRealtime();