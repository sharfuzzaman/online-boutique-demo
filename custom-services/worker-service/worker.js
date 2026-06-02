const amqp = require("amqplib");
const axios = require("axios");

const RABBITMQ_URL = "amqp://rabbitmq";
const QUEUE = "checkout";

// Replace with real checkout service
const CHECKOUT_URL = "http://checkoutservice:5050";

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function processMessage(channel, msg) {
  const content = JSON.parse(msg.content.toString());
  const { data } = content;
  let attempts = content.attempts || 0;

  try {
    console.log("Processing order:", data);

    // Call checkout service (adjust endpoint if needed)
    await axios.post(`${CHECKOUT_URL}/checkout`, data);

    console.log("Success");
    channel.ack(msg);

  } catch (err) {
    attempts++;
    console.error(`Failed attempt ${attempts}`);

    if (attempts < 3) {
      const delay = Math.pow(2, attempts) * 1000;
      console.log(`Retrying in ${delay} ms`);

      await sleep(delay);

      content.attempts = attempts;

      channel.sendToQueue(
        QUEUE,
        Buffer.from(JSON.stringify(content)),
        { persistent: true }
      );
    } else {
      console.error("Max retries reached, dropping message");
    }

    channel.ack(msg);
  }
}

async function start() {
  const conn = await amqp.connect(RABBITMQ_URL);
  const channel = await conn.createChannel();

  await channel.assertQueue(QUEUE, { durable: true });

  console.log("Worker started...");

  channel.consume(QUEUE, msg => {
    if (msg) {
      processMessage(channel, msg);
    }
  });
}

start();