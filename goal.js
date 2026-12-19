#!/usr/bin/env node

const axios = require('axios');
const readline = require('readline/promises');
const { stdin, stdout } = require('process');

const BASE_URL = 'http://localhost:3000';

function printStatus(data) {
    console.log('');
    console.log('Follower Goal');
    console.log(`📊 Current followers: ${data.follower_count}`);
    console.log(`🏁 Goal: ${data.target}`);
    console.log(`📈 Progress: ${Math.round(data.percentage)}%`);
    console.log(`➡️  Remaining: ${Math.max(0, data.target - data.follower_count)}`);
    console.log('');
}

async function getStatus() {
    const response = await axios.get(`${BASE_URL}/api/current-followers`);
    return response.data;
}

async function promptNumber(rl, label) {
    const answer = (await rl.question(label)).trim();
    const value = parseInt(answer, 10);
    if (!answer || isNaN(value) || value < 0) {
        console.log('Please enter a valid number.');
        return null;
    }
    return value;
}

async function main() {
    const rl = readline.createInterface({ input: stdin, output: stdout });

    try {
        let running = true;

        while (running) {
            const status = await getStatus();
            printStatus(status);

            console.log('1) Set current followers');
            console.log('2) Set follower goal');
            console.log('3) Add a follow');
            console.log('4) Refresh');
            console.log('5) Quit');

            const choice = (await rl.question('Choose an option: ')).trim();

            if (choice === '1') {
                const count = await promptNumber(rl, 'Current followers: ');
                if (count === null) {
                    continue;
                }
                await axios.post(`${BASE_URL}/api/set-followers`, { count });
                console.log('✅ Current followers updated.');
            } else if (choice === '2') {
                const target = await promptNumber(rl, 'Follower goal: ');
                if (target === null || target === 0) {
                    if (target === 0) {
                        console.log('Goal must be greater than 0.');
                    }
                    continue;
                }
                await axios.post(`${BASE_URL}/api/set-goal`, { target });
                console.log('✅ Follower goal updated.');
            } else if (choice === '3') {
                await axios.post(`${BASE_URL}/api/new-follow`);
                console.log('✅ Follow added.');
            } else if (choice === '4') {
                console.log('Refreshing...');
            } else if (choice === '5' || choice.toLowerCase() === 'q') {
                running = false;
            } else {
                console.log('Please choose 1-5.');
            }
        }
    } catch (error) {
        if (error.code === 'ECONNREFUSED') {
            console.log('❌ Server is not running. Please start it first:');
            console.log('   node server.js');
        } else {
            console.error('❌ Error updating follower goal:', error.message);
        }
        process.exitCode = 1;
    } finally {
        rl.close();
    }
}

main();
