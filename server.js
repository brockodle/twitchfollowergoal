require('dotenv').config();
const express = require('express');
const cors = require('cors');
const axios = require('axios');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

// Add cache-busting headers for all static files
app.use(express.static('.', {
    setHeaders: (res, path) => {
        res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.set('Pragma', 'no-cache');
        res.set('Expires', '0');
    }
}));

// Twitch API credentials from environment variables
const TWITCH_CLIENT_ID = process.env.TWITCH_CLIENT_ID;
const TWITCH_CLIENT_SECRET = process.env.TWITCH_CLIENT_SECRET;
const TWITCH_USERNAME = process.env.TWITCH_USERNAME;

// Validate required environment variables
if (!TWITCH_CLIENT_ID || !TWITCH_CLIENT_SECRET) {
    console.error('Error: TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET must be set in .env file');
    process.exit(1);
}

// Store tokens in memory (in production, use a database)
let twitchAppToken = null;

const GOAL_STATE_PATH = path.join(__dirname, 'goal-state.json');

function loadGoalState() {
    const defaults = {
        current: process.env.MANUAL_FOLLOWER_COUNT ? parseInt(process.env.MANUAL_FOLLOWER_COUNT) : 15,
        target: 200
    };

    try {
        if (fs.existsSync(GOAL_STATE_PATH)) {
            const saved = JSON.parse(fs.readFileSync(GOAL_STATE_PATH, 'utf8'));
            return {
                current: Number.isFinite(parseInt(saved.current, 10)) ? parseInt(saved.current, 10) : defaults.current,
                target: Number.isFinite(parseInt(saved.target, 10)) && parseInt(saved.target, 10) > 0 ? parseInt(saved.target, 10) : defaults.target
            };
        }
    } catch (error) {
        console.error('Failed to load goal-state.json:', error.message);
    }

    return defaults;
}

function saveGoalState() {
    fs.writeFileSync(GOAL_STATE_PATH, JSON.stringify({
        current: currentFollowerCount,
        target: followerGoalTarget
    }, null, 2));
}

const goalState = loadGoalState();

// Store current follower count and allow real-time updates
let currentFollowerCount = goalState.current;
let followerGoalTarget = goalState.target;

console.log(`Initializing follower count: ${currentFollowerCount} (from ${process.env.MANUAL_FOLLOWER_COUNT ? 'MANUAL_FOLLOWER_COUNT' : 'saved state'})`);
console.log(`Initializing follower goal: ${followerGoalTarget}`);

// Function to get Twitch App Access Token
async function getTwitchAppToken() {
    if (twitchAppToken) {
        return twitchAppToken;
    }
    
    try {
        const response = await axios.post('https://id.twitch.tv/oauth2/token', {
            client_id: TWITCH_CLIENT_ID,
            client_secret: TWITCH_CLIENT_SECRET,
            grant_type: 'client_credentials'
        });
        
        twitchAppToken = response.data.access_token;
        console.log('Got Twitch App Access Token');
        return twitchAppToken;
    } catch (error) {
        console.error('Failed to get Twitch App Access Token:', error.response?.data || error.message);
        return null;
    }
}

async function fetchTwitchFollowerCount() {
    if (!TWITCH_CLIENT_ID || !TWITCH_CLIENT_SECRET || TWITCH_CLIENT_ID === 'your_twitch_client_id' || TWITCH_CLIENT_ID === 'your_twitch_client_id_here') {
        return null;
    }

    const token = await getTwitchAppToken();
    if (!token) {
        return null;
    }

    const userResponse = await axios.get('https://api.twitch.tv/helix/users', {
        params: {
            login: TWITCH_USERNAME
        },
        headers: {
            'Client-ID': TWITCH_CLIENT_ID,
            'Authorization': `Bearer ${token}`
        }
    });

    if (userResponse.data.data.length === 0) {
        const error = new Error(`User ${TWITCH_USERNAME} not found`);
        error.status = 404;
        throw error;
    }

    const userId = userResponse.data.data[0].id;
    console.log('Found user ID:', userId);

    const followersResponse = await axios.get('https://api.twitch.tv/helix/channels/followers', {
        params: {
            broadcaster_id: userId,
            first: 1
        },
        headers: {
            'Client-ID': TWITCH_CLIENT_ID,
            'Authorization': `Bearer ${token}`
        }
    });

    return Number(followersResponse.data.total) || 0;
}

function followerGoalPayload(followerCount, extra = {}) {
    return {
        follower_count: followerCount,
        target: followerGoalTarget,
        percentage: Math.min(100, (followerCount / followerGoalTarget) * 100),
        ...extra
    };
}

// Serve the main page
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// Get Twitch follower count
app.get('/api/twitch-followers', async (req, res) => {
    try {
        console.log(`Fetching Twitch follower count for ${TWITCH_USERNAME}...`);
        
        // Check if we have proper Twitch credentials
        if (!TWITCH_CLIENT_ID || !TWITCH_CLIENT_SECRET || TWITCH_CLIENT_ID === 'your_twitch_client_id') {
            console.log('Twitch credentials not configured, using mock data');
            return res.json(followerGoalPayload(15, { mock: true }));
        }
        
        const followerCount = await fetchTwitchFollowerCount();
        if (followerCount === null) {
            console.log('Failed to get Twitch token, using mock data');
            return res.json(followerGoalPayload(15, { mock: true }));
        }

        currentFollowerCount = followerCount;
        saveGoalState();
        console.log(`📊 Current follower count: ${followerCount}`);
        
        res.json(followerGoalPayload(followerCount));
        
    } catch (error) {
        console.error('Twitch API error:', error.response?.data || error.message);
        
        // Fallback to mock data if Twitch API fails
        res.json(followerGoalPayload(15, { mock: true }));
    }
});

// Set initial follower count
app.post('/api/set-followers', (req, res) => {
    const { count } = req.body;
    
    if (!count || isNaN(parseInt(count))) {
        return res.status(400).json({ error: 'Invalid follower count' });
    }
    
    currentFollowerCount = parseInt(count);
    saveGoalState();
    console.log(`Follower count set to: ${currentFollowerCount}`);
    
    res.json({
        success: true,
        ...followerGoalPayload(currentFollowerCount)
    });
});

// Set follower goal target
app.post('/api/set-goal', (req, res) => {
    const { target } = req.body;

    if (!target || isNaN(parseInt(target)) || parseInt(target) <= 0) {
        return res.status(400).json({ error: 'Invalid follower goal' });
    }

    followerGoalTarget = parseInt(target);
    saveGoalState();
    console.log(`Follower goal set to: ${followerGoalTarget}`);

    res.json({
        success: true,
        ...followerGoalPayload(currentFollowerCount)
    });
});

// Increment follower count (for new follows)
app.post('/api/new-follow', (req, res) => {
    currentFollowerCount += 1;
    saveGoalState();
    console.log(`🎉 New follow! Count now: ${currentFollowerCount}`);
    
    res.json({
        success: true,
        ...followerGoalPayload(currentFollowerCount)
    });
});

// Get current follower count
app.get('/api/current-followers', async (req, res) => {
    try {
        const followerCount = await fetchTwitchFollowerCount();
        if (followerCount !== null) {
            currentFollowerCount = followerCount;
            saveGoalState();
        }
    } catch (error) {
        console.error('Twitch API error:', error.response?.data || error.message);
    }

    res.json(followerGoalPayload(currentFollowerCount));
});

// Goal data from the current follower count
app.get('/api/goal', async (req, res) => {
    try {
        const followerCount = await fetchTwitchFollowerCount();
        if (followerCount !== null) {
            currentFollowerCount = followerCount;
            saveGoalState();
        }
    } catch (error) {
        console.error('Twitch API error:', error.response?.data || error.message);
    }

    res.json({
        data: [{
            id: 1,
            title: "Follower Goal",
            amount: {
                current: currentFollowerCount,
                target: followerGoalTarget
            },
            to_go: {
                ends_at: null
            }
        }]
    });
});

// Check authentication status
app.get('/api/auth-status', (req, res) => {
    // Set headers to prevent caching
    res.set({
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache',
        'Expires': '0'
    });
    
    res.json({ authenticated: true });
});

// Handle browser-sync requests gracefully
app.get('/browser-sync/*', (req, res) => {
    res.status(404).json({ error: 'Browser-sync not configured' });
});

// Start server
app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});
