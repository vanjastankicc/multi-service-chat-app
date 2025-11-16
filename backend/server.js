const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const Redis = require('ioredis');
const { Pool } = require('pg');

const app = express();
const server = http.createServer(app);
const io = new Server(server);


const pool = new Pool({
    host: 'postgres-service',  
    user: 'postgres',           
    password: 'postgres',       
    database: 'chatdb',
    port: 5432
});


pool.connect()
    .then(client => {
        console.log('Connected to PostgreSQL');
        client.release();
    })
    .catch(err => {
        console.error('Error connecting to PostgreSQL:', err);
    });

const redisSubscriber = new Redis({
    host: 'redis-service',  
    port: 6379              
});

const redisPublisher = new Redis({
    host: 'redis-service',  
    port: 6379              
});

redisSubscriber.on('connect', () => {
    console.log('Subscriber connected to Redis');
});

redisSubscriber.subscribe('chat', (err, count) => {
    if (err) {
        console.log('Error subscribing to Redis channel');
    } else {
        console.log(`Subscribed to ${count} Redis channel(s)`);
    }
});

redisSubscriber.on('message', (channel, message) => {
    if (channel === 'chat') {
        io.emit('chat message', message);
    }
});

async function createTable() {
    const createTableQuery = `
        CREATE TABLE IF NOT EXISTS chat_messages (
            id SERIAL PRIMARY KEY,
            username VARCHAR(255) NOT NULL,
            message TEXT NOT NULL,
            timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    `;
    try {
        await pool.query(createTableQuery);
        console.log('Chat messages table is ready.');
    } catch (err) {
        console.error('Error creating table:', err);
    }
}

createTable();

app.get('/', (req, res) => {
    res.send({ message: "Socket.io backend is running!" });
});

io.on('connection', (socket) => {
    console.log('A user connected:', socket.id);

    socket.on('chat message', async (msg) => {
        console.log('Message received:', msg);

        const [username, ...messageParts] = msg.split(': ');
        const message = messageParts.join(': ');

        try {
            await pool.query(
                'INSERT INTO chat_messages (username, message) VALUES ($1, $2)', 
                [username, message]
            );
            console.log('Message saved to database');
        } catch (err) {
            console.error('Error saving message to database:', err);
        }

        try {
            await redisPublisher.publish('chat', msg);
            console.log('Message published to Redis');
        } catch (err) {
            console.error('Error publishing message to Redis:', err);
        }
    });

    socket.on('disconnect', () => {
        console.log('User disconnected:', socket.id);
    });
});

server.listen(3000, () => {
    console.log('Backend server running on http://localhost:3000');
});
