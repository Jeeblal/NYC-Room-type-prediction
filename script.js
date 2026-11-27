// Change this if your FastAPI server is running on a different host or port.
const API_BASE_URL = "https://nyc-room-type-prediction-pwx5.onrender.com";

const form = document.getElementById("predictionForm");
const predictBtn = document.getElementById("predictBtn");
const sampleBtn = document.getElementById("sampleBtn");
const resetBtn = document.getElementById("resetBtn");
const emptyState = document.getElementById("emptyState");
const resultContent = document.getElementById("resultContent");
const errorMessage = document.getElementById("errorMessage");
const errorText = document.getElementById("errorText");
const toast = document.getElementById("toast");

const sample = {
  neighbourhood_group: "Manhattan",
  neighbourhood: "Midtown",
  latitude: 40.75362,
  longitude: -73.98377,
  price: 225,
  minimum_nights: 1,
  number_of_reviews: 45,
  reviews_per_month: 0.38,
  calculated_host_listings_count: 2,
  availability_365: 355
};

function setApiStatus(status, message) {
  const light = document.getElementById("statusLight");
  const label = document.getElementById("statusText");
  light.className = "status-light " + status;
  label.textContent = message;
}
async function checkApi() {
  try {
    const res = await fetch(`${API_BASE_URL}/health`, {method: "GET"});
    if (!res.ok) throw new Error("Health check failed");
    const data = await res.json();
    setApiStatus(data.model_loaded ? "online" : "offline", data.model_loaded ? "API connected" : "API online · model missing");
  } catch {
    setApiStatus("offline", "API not connected");
  }
}
function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => toast.classList.remove("show"), 2600);
}
function fillForm(data) {
  Object.entries(data).forEach(([key, value]) => {
    const element = form.elements.namedItem(key);
    if (element) element.value = value ?? "";
  });
}
function resetResults() {
  resultContent.classList.add("hidden");
  errorMessage.classList.add("hidden");
  emptyState.classList.remove("hidden");
}
function setLoading(isLoading) {
  predictBtn.disabled = isLoading;
  predictBtn.querySelector(".btn-label").textContent = isLoading ? "Analyzing listing…" : "Predict room type";
  predictBtn.querySelector(".btn-arrow").textContent = isLoading ? "◌" : "↗";
}
function roomDescription(room) {
  const descriptions = {
    "Entire home/apt": "The model estimates that guests will have the entire home or apartment to themselves.",
    "Private room": "The model estimates that the listing is a private room within a shared property.",
    "Shared room": "The model estimates that guests share the sleeping space with others."
  };
  return descriptions[room] || "The model estimated this room category from the listing attributes.";
}
function formatClassName(name) {
  return name.replaceAll("/", " / ");
}
function renderPrediction(data) {
  emptyState.classList.add("hidden");
  errorMessage.classList.add("hidden");
  resultContent.classList.remove("hidden");

  const room = data.predicted_room_type;
  const probabilities = data.probabilities || {};
  const entries = Object.entries(probabilities).sort((a, b) => b[1] - a[1]);
  const best = entries.find(([label]) => label === room)?.[1] ?? entries[0]?.[1] ?? 0;
  const confidencePercent = Math.max(0, Math.min(100, best * 100));

  document.getElementById("predictedType").textContent = room;
  document.getElementById("predictionDescription").textContent = roomDescription(room);
  document.getElementById("confidenceValue").textContent = `${confidencePercent.toFixed(1)}%`;

  const confidenceBar = document.getElementById("confidenceBar");
  confidenceBar.style.width = "0";
  requestAnimationFrame(() => setTimeout(() => confidenceBar.style.width = `${confidencePercent}%`, 80));

  const list = document.getElementById("probabilityList");
  list.innerHTML = "";
  entries.forEach(([label, probability], index) => {
    const percent = Math.max(0, Math.min(100, probability * 100));
    const row = document.createElement("div");
    row.className = "probability-row";
    row.innerHTML = `
      <div class="probability-meta"><span>${escapeHTML(formatClassName(label))}</span><strong>${percent.toFixed(1)}%</strong></div>
      <div class="prob-track"><div class="prob-fill ${index === 0 ? "top" : "other"}" style="width:0"></div></div>
    `;
    list.appendChild(row);
    const bar = row.querySelector(".prob-fill");
    requestAnimationFrame(() => setTimeout(() => bar.style.width = `${percent}%`, 120 + index * 120));
  });
  document.getElementById("resultPanel").scrollIntoView({behavior:"smooth", block:"nearest"});
}
function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, ch => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  }[ch]));
}
function payloadFromForm() {
  const fd = new FormData(form);
  return {
    neighbourhood_group: fd.get("neighbourhood_group"),
    neighbourhood: fd.get("neighbourhood").trim(),
    latitude: Number(fd.get("latitude")),
    longitude: Number(fd.get("longitude")),
    price: Number(fd.get("price")),
    minimum_nights: Number(fd.get("minimum_nights")),
    number_of_reviews: Number(fd.get("number_of_reviews")),
    reviews_per_month: fd.get("reviews_per_month") === "" ? null : Number(fd.get("reviews_per_month")),
    calculated_host_listings_count: Number(fd.get("calculated_host_listings_count")),
    availability_365: Number(fd.get("availability_365"))
  };
}
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!form.reportValidity()) return;
  setLoading(true);
  emptyState.classList.add("hidden");
  resultContent.classList.add("hidden");
  errorMessage.classList.add("hidden");

  try {
    const response = await fetch(`${API_BASE_URL}/predict`, {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify(payloadFromForm())
    });
    const data = await response.json();
    if (!response.ok) {
      const detail = data.detail;
      throw new Error(typeof detail === "string" ? detail : JSON.stringify(detail || data));
    }
    renderPrediction(data);
    showToast("Prediction complete ✦");
  } catch (error) {
    emptyState.classList.add("hidden");
    errorMessage.classList.remove("hidden");
    errorText.textContent = error.message.includes("Failed to fetch")
      ? "Cannot reach FastAPI. Start your backend and check that the API URL is correct. If opened as a file, also verify CORS is enabled."
      : error.message;
  } finally {
    setLoading(false);
  }
});
sampleBtn.addEventListener("click", () => {
  fillForm(sample);
  resetResults();
  showToast("Sample listing details filled");
});
resetBtn.addEventListener("click", () => {
  setTimeout(() => {
    resetResults();
    showToast("Form cleared");
  }, 0);
});
document.getElementById("againBtn").addEventListener("click", () => {
  resetResults();
  document.getElementById("borough").focus();
});
document.getElementById("retryBtn").addEventListener("click", () => {
  form.requestSubmit();
});
checkApi();
