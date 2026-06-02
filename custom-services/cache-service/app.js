const express = require("express");
const redis = require("redis");
const axios = require("axios");

const app = express();

const REDIS_URL = "redis://custom-cache:6379";
const PRODUCT_SERVICE_URL = "http://productcatalogservice:3550";

const client = redis.createClient({ url: REDIS_URL });

client.connect().then(() => {
  console.log("Connected to Redis");
});

app.get("/health", (req, res) => res.send("OK"));

app.get("/product/:id", async (req, res) => {
  const id = req.params.id;

  try {
    const cached = await client.get(id);

    if (cached) {
      console.log("CACHE HIT");
      return res.json(JSON.parse(cached));
    }

    console.log("CACHE MISS");

    const response = await axios.get(
      `${PRODUCT_SERVICE_URL}/products/${id}`
    );

    const product = response.data;

    await client.set(id, JSON.stringify(product), {
      EX: 60
    });

    res.json(product);

  } catch (err) {
    console.error("Error:", err.message);
    res.status(500).send("Error fetching product");
  }
});

app.listen(3000, () => {
  console.log("Cache service running on port 3000");
});