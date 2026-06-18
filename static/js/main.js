// Global state management
let releaseNotes = [];
let activeFilter = 'all';
let searchQuery = '';

// DOM Elements
const refreshBtn = document.getElementById('refresh-btn');
const refreshIcon = document.getElementById('refresh-icon');
const lastUpdatedText = document.getElementById('last-updated-text');
const searchInput = document.getElementById('search-input');
const clearSearchBtn = document.getElementById('clear-search-btn');
const filterContainer = document.getElementById('filter-container');
const cardsContainer = document.getElementById('cards-container');
const loadingContainer = document.getElementById('loading-container');
const emptyState = document.getElementById('empty-state');

// Modal Elements
const tweetModal = document.getElementById('tweet-modal');
const tweetTextarea = document.getElementById('tweet-textarea');
const charCounter = document.getElementById('char-counter');
const closeModalBtn = document.getElementById('close-modal-btn');
const cancelTweetBtn = document.getElementById('cancel-tweet-btn');
const submitTweetBtn = document.getElementById('submit-tweet-btn');

// Initialize the app
document.addEventListener('DOMContentLoaded', () => {
    fetchReleaseNotes();
    setupEventListeners();
});

// Setup core interactive listeners
function setupEventListeners() {
    // Refresh button
    refreshBtn.addEventListener('click', () => {
        fetchReleaseNotes(true);
    });

    // Real-time search filter
    searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value.toLowerCase().trim();
        clearSearchBtn.style.display = searchQuery ? 'block' : 'none';
        renderFilteredNotes();
    });

    // Clear search button
    clearSearchBtn.addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        clearSearchBtn.style.display = 'none';
        renderFilteredNotes();
    });

    // Category filter tag tabs
    filterContainer.addEventListener('click', (e) => {
        if (e.target.classList.contains('filter-tag')) {
            // Toggle active class
            document.querySelectorAll('.filter-tag').forEach(tag => tag.classList.remove('active'));
            e.target.classList.add('active');

            activeFilter = e.target.dataset.type;
            renderFilteredNotes();
        }
    });

    // Character counter inside tweet composer
    tweetTextarea.addEventListener('input', () => {
        updateCharCounter();
    });

    // Modal dismiss triggers
    closeModalBtn.addEventListener('click', hideTweetModal);
    cancelTweetBtn.addEventListener('click', hideTweetModal);
    
    // Close modal when clicking outside card
    tweetModal.addEventListener('click', (e) => {
        if (e.target === tweetModal) {
            hideTweetModal();
        }
    });

    // Submit tweet to Twitter/X
    submitTweetBtn.addEventListener('click', () => {
        const text = tweetTextarea.value.trim();
        if (text.length === 0) return;
        if (text.length > 280) {
            alert('Your tweet exceeds the 280 character limit!');
            return;
        }
        
        // Open Twitter Web Intent in a new tab
        const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
        window.open(twitterUrl, '_blank', 'noopener,noreferrer');
        hideTweetModal();
    });
}

// Fetch notes from Flask API
async function fetchReleaseNotes(forceRefresh = false) {
    // Set loading UI states
    setLoadingState(true);
    
    try {
        const url = `/api/release-notes${forceRefresh ? '?refresh=true' : ''}`;
        const response = await fetch(url);
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const data = await response.json();
        releaseNotes = data.notes || [];
        
        // Update last fetched timestamp UI
        if (data.last_fetched) {
            lastUpdatedText.textContent = `Updated: ${data.last_fetched}`;
        }
        
        renderFilteredNotes();
    } catch (error) {
        console.error('Failed to load release notes:', error);
        lastUpdatedText.textContent = 'Failed to fetch latest notes';
        showErrorMessage(error.message);
    } finally {
        setLoadingState(false);
    }
}

// Handle Loading Spinner and Skeletons
function setLoadingState(isLoading) {
    if (isLoading) {
        refreshBtn.disabled = true;
        refreshIcon.classList.add('fa-spin-fast');
        loadingContainer.style.display = 'grid';
        cardsContainer.style.display = 'none';
        emptyState.style.display = 'none';
    } else {
        refreshBtn.disabled = false;
        refreshIcon.classList.remove('fa-spin-fast');
        loadingContainer.style.display = 'none';
        cardsContainer.style.display = 'grid';
    }
}

// Filter and Render logic
function renderFilteredNotes() {
    // Apply filters
    const filtered = releaseNotes.filter(note => {
        // Category Filter
        const matchesCategory = activeFilter === 'all' || 
                                note.type.toLowerCase() === activeFilter.toLowerCase();
        
        // Search Filter
        const noteTextContent = extractPlainText(note.content).toLowerCase();
        const matchesSearch = !searchQuery || 
                              note.type.toLowerCase().includes(searchQuery) ||
                              note.date.toLowerCase().includes(searchQuery) ||
                              noteTextContent.includes(searchQuery);
                              
        return matchesCategory && matchesSearch;
    });

    // Clear old cards
    cardsContainer.innerHTML = '';

    if (filtered.length === 0) {
        emptyState.style.display = 'block';
        return;
    }

    emptyState.style.display = 'none';

    // Inject cards
    filtered.forEach(note => {
        const card = createCardElement(note);
        cardsContainer.appendChild(card);
    });
}

// Helper to construct a single release note card DOM element
function createCardElement(note) {
    const card = document.createElement('article');
    const categoryClass = note.type ? `category-${note.type.toLowerCase()}` : '';
    card.className = `release-card ${categoryClass}`;
    
    // Select appropriate badge class based on release type
    let badgeClass = 'badge-default';
    const typeLower = note.type.toLowerCase();
    if (typeLower === 'feature') badgeClass = 'badge-feature';
    else if (typeLower === 'announcement') badgeClass = 'badge-announcement';
    else if (typeLower === 'issue') badgeClass = 'badge-issue';
    else if (typeLower === 'deprecated' || typeLower === 'deprecation') badgeClass = 'badge-deprecated';

    card.innerHTML = `
        <div class="card-header-row">
            <div class="card-meta">
                <span class="badge ${badgeClass}">${note.type}</span>
                <span class="card-date">
                    <i class="fa-regular fa-calendar"></i>
                    ${note.date}
                </span>
            </div>
        </div>
        <div class="card-content">
            ${note.content}
        </div>
        <div class="card-footer">
            <button class="btn btn-card-tweet" title="Share this release on Twitter">
                <i class="fa-brands fa-twitter"></i>
                <span>Tweet Update</span>
            </button>
        </div>
    `;

    // Hook tweet button event handler
    const tweetBtn = card.querySelector('.btn-card-tweet');
    tweetBtn.addEventListener('click', () => {
        openTweetComposer(note);
    });

    return card;
}

// Strip HTML tags and format text links for clean tweeting
function extractPlainText(htmlContent) {
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = htmlContent;
    
    // Format links so we keep their URLs
    const links = tempDiv.querySelectorAll('a');
    links.forEach(link => {
        const text = link.textContent.trim();
        const href = link.getAttribute('href');
        // Ignore internal page hash links
        if (href && !href.startsWith('#')) {
            // Keep it simple, just add link details inline
            link.textContent = ` ${text} (${href}) `;
        }
    });

    return tempDiv.textContent || tempDiv.innerText || '';
}

// Open custom compose tweet popup modal
function openTweetComposer(note) {
    // Strip HTML and build default text draft
    let rawText = extractPlainText(note.content);
    // Replace multiple spaces/newlines with a single space
    rawText = rawText.replace(/\s+/g, ' ').trim();
    
    const prefix = `BigQuery Update: [${note.date}] [${note.type}]\n`;
    const hashtags = `\n#BigQuery #GoogleCloud`;
    
    // Calculate space remaining for detailed text
    const maxTextLength = 280 - prefix.length - hashtags.length - 10; // safety padding
    
    let trimmedText = rawText;
    if (rawText.length > maxTextLength) {
        trimmedText = rawText.substring(0, maxTextLength - 3) + '...';
    }
    
    // Compose final text
    const tweetText = `${prefix}${trimmedText}${hashtags}`;
    
    // Set to modal textarea and show it
    tweetTextarea.value = tweetText;
    updateCharCounter();
    showTweetModal();
}

// Tweet Char Limit Tracker
function updateCharCounter() {
    const len = tweetTextarea.value.length;
    charCounter.textContent = `${len} / 280`;
    
    charCounter.className = 'char-count';
    if (len > 250 && len <= 280) {
        charCounter.classList.add('warning');
    } else if (len > 280) {
        charCounter.classList.add('danger');
    }
}

// Modal Animation UI state handlers
function showTweetModal() {
    tweetModal.style.display = 'flex';
    document.body.style.overflow = 'hidden'; // Disable page scrolling
}

function hideTweetModal() {
    tweetModal.style.display = 'none';
    document.body.style.overflow = 'auto'; // Re-enable page scrolling
}

// Error state display
function showErrorMessage(message) {
    cardsContainer.innerHTML = `
        <div class="empty-state-container" style="border-color: var(--badge-issue-border);">
            <div class="empty-state-icon" style="color: var(--badge-issue-text);">
                <i class="fa-solid fa-triangle-exclamation"></i>
            </div>
            <h3>Error loading updates</h3>
            <p>${message}</p>
            <button class="btn btn-secondary" style="margin-top: 1.5rem;" onclick="fetchReleaseNotes(true)">
                <i class="fa-solid fa-arrows-rotate"></i> Try Again
            </button>
        </div>
    `;
}
