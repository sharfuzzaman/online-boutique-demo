const express = require("express");
const amqp = require("amqplib");

const app = express();
app.use(express.json());

const RABBITMQ_URL = "amqp://rabbitmq";
const QUEUE = "checkout";

let channel;

// Connect to RabbitMQ with retry
async function connectQueue() {
  try {
    const conn = await amqp.connect(RABBITMQ_URL);
    channel = await conn.createChannel();
    await channel.assertQueue(QUEUE, { durable: true });
    console.log("Connected to RabbitMQ");
  } catch (err) {
    console.error("RabbitMQ connection failed, retrying...", err);
    setTimeout(connectQueue, 5000);
  }
}

connectQueue();

// Health check
app.get("/health", (req, res) => {
  res.send("OK");
});

// Buffer endpoint
app.post("/checkout", async (req, res) => {
  try {
    const message = {
      data: req.body,
      attempts: 0,
      timestamp: Date.now()
    };

    channel.sendToQueue(
      QUEUE,
      Buffer.from(JSON.stringify(message)),
      { persistent: true }
    );

    res.status(202).json({
      status: "queued",
      message: "Request buffered successfully"
    });
  } catch (err) {
    console.error("Queue error:", err);
    res.status(500).json({ error: "Queue failed" });
  }
});

const PORT = 3000;
app.listen(PORT, () => {
  console.log(`Buffer service running on port ${PORT}`);
});