// Global A.V. Website - Main Application

(function(){
  // ---- Utilities ----
  const API_TIMEOUT = 5000; // 5 second timeout for API calls

  function fetchWithTimeout(url, options = {}) {
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('API timeout')), options.timeout || API_TIMEOUT)
    );
    return Promise.race([fetch(url, options), timeoutPromise]);
  }

  // ---- Mobile Menu ----
  const menuToggle = document.getElementById('menuToggle');
  const mobileMenu = document.getElementById('mobileMenu');

  if (menuToggle && mobileMenu) {
    menuToggle.addEventListener('click', function(){
      mobileMenu.classList.toggle('show');
    });
  }

  // Close menu when link is clicked
  const mobileLinks = mobileMenu?.querySelectorAll('a');
  mobileLinks?.forEach(link => {
    link.addEventListener('click', function(){
      mobileMenu.classList.remove('show');
    });
  });

  // Close menu when clicking outside
  document.addEventListener('click', function(e){
    if (mobileMenu?.classList.contains('show') &&
        !mobileMenu.contains(e.target) &&
        e.target !== menuToggle) {
      mobileMenu.classList.remove('show');
    }
  });

  // ---- Year in footer ----
  const yearEl = document.getElementById('year');
  if (yearEl) {
    yearEl.textContent = new Date().getFullYear();
  }

  // ---- Service area dataset ----
  const SERVICE_AREAS = [
    {
      region: "Tampa Bay Metro",
      zipPrefixes: ["335","336","337"],
      cities: ["tampa","st petersburg","saint petersburg","clearwater","brandon","riverview","wesley chapel",
        "land o lakes","lutz","carrollwood","town n country","temple terrace","plant city","valrico","seffner",
        "lithia","ruskin","apollo beach","sun city center","largo","pinellas park","dunedin","palm harbor",
        "oldsmar","safety harbor","new port richey","trinity","odessa","zephyrhills"],
      hub: { lat: 27.9506, lon: -82.4572, label: "our Tampa hub" }
    },
    {
      region: "Greater Orlando / Central Florida",
      zipPrefixes: ["327","328","347"],
      cities: ["orlando","winter park","winter garden","kissimmee","sanford","lake mary","altamonte springs",
        "apopka","ocoee","windermere","winter springs","oviedo","casselberry","longwood","clermont","celebration",
        "lake nona","dr phillips","doctor phillips"],
      hub: { lat: 28.5383, lon: -81.3792, label: "our Orlando hub" }
    },
    {
      region: "Jacksonville / Northeast Florida",
      zipPrefixes: ["320","322"],
      cities: ["jacksonville","jacksonville beach","ponte vedra beach","st augustine","saint augustine",
        "orange park","fleming island","fernandina beach","nocatee","middleburg","green cove springs",
        "neptune beach","atlantic beach"],
      hub: { lat: 30.3322, lon: -81.6557, label: "our Jacksonville hub" }
    },
    {
      region: "Sarasota / Bradenton (secondary coverage)",
      zipPrefixes: ["342","341"],
      cities: ["sarasota","bradenton","venice","lakewood ranch","siesta key"],
      hub: { lat: 27.3364, lon: -82.5307, label: "our Sarasota hub" }
    }
  ];

  function normalize(s) {
    return s.trim().toLowerCase().replace(/[^a-z0-9 ]/g, '');
  }

  function matchLocation(raw) {
    const q = normalize(raw);
    if (!q) return null;

    const zipMatch = q.match(/\b\d{5}\b/);
    if (zipMatch) {
      const prefix = zipMatch[0].slice(0, 3);
      for (let i = 0; i < SERVICE_AREAS.length; i++) {
        if (SERVICE_AREAS[i].zipPrefixes.indexOf(prefix) !== -1) return SERVICE_AREAS[i];
      }
      return { outOfArea: true, inputZip: zipMatch[0] };
    }

    for (let j = 0; j < SERVICE_AREAS.length; j++) {
      const area = SERVICE_AREAS[j];
      for (let k = 0; k < area.cities.length; k++) {
        if (q.indexOf(area.cities[k]) !== -1) return area;
      }
    }
    return { outOfArea: true };
  }

  function renderResult(match, sourceLabel) {
    const box = document.getElementById('checkerResult');
    const title = document.getElementById('resultTitle');
    const body = document.getElementById('resultBody');
    box.classList.add('show');
    hideTripEstimate();

    if (!match) {
      box.classList.remove('in-area');
      box.classList.add('out-area');
      title.textContent = "Enter a ZIP code or city";
      body.textContent = "Try a Florida ZIP code (e.g. 33610) or a city name like Tampa, Orlando, or Jacksonville.";
      return null;
    }

    if (match.outOfArea) {
      box.classList.remove('in-area');
      box.classList.add('out-area');
      title.textContent = "Outside our primary service area";
      body.textContent = "We focus on Tampa Bay, Orlando, Jacksonville, and Sarasota/Bradenton, but we do take on larger commercial and institutional projects statewide. Call (813) 458-8900 or send a quote request below and we'll let you know.";
      return null;
    }

    box.classList.remove('out-area');
    box.classList.add('in-area');
    title.textContent = "Good news — we cover " + match.region + (sourceLabel ? " (" + sourceLabel + ")" : "");
    body.textContent = "Send a quote request below with your project details, or call (813) 458-8900 to talk to our team directly.";
    return match;
  }

  // ---- Travel mileage & gas cost estimate ----
  const MILES_PER_METER = 1 / 1609.34;
  let currentTrip = null; // { miles }

  function hideTripEstimate() {
    document.getElementById('tripEstimate').classList.remove('show');
    document.getElementById('tripStatus').textContent = '';
    currentTrip = null;
  }

  function setTripStatus(msg) {
    document.getElementById('tripStatus').textContent = msg;
  }

  function geocodeText(query) {
    const url = "https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=us&limit=1&q=" + encodeURIComponent(query + ", FL");
    return fetchWithTimeout(url).then(r => r.json()).then(results => {
      if (!results || !results.length) throw new Error('no geocode match');
      return { lat: parseFloat(results[0].lat), lon: parseFloat(results[0].lon) };
    });
  }

  function fetchDrivingRoute(originLat, originLon, destLat, destLon) {
    const url = "https://router.project-osrm.org/route/v1/driving/" +
      originLon + "," + originLat + ";" + destLon + "," + destLat + "?overview=false";
    return fetchWithTimeout(url).then(r => r.json()).then(data => {
      if (!data.routes || !data.routes.length) throw new Error('no route');
      const route = data.routes[0];
      return { meters: route.distance, seconds: route.duration };
    });
  }

  function updateTripCost() {
    if (!currentTrip) return;
    const mpg = parseFloat(document.getElementById('mpgInput').value) || 18;
    const price = parseFloat(document.getElementById('gasPriceInput').value) || 0;
    const roundTripMiles = currentTrip.miles * 2;
    const gallons = roundTripMiles / mpg;
    const cost = gallons * price;
    document.getElementById('tripCost').textContent = '$' + cost.toFixed(2) +
      ' (' + roundTripMiles.toFixed(1) + ' mi round trip)';
  }

  function showTripEstimate(destLat, destLon, area) {
    setTripStatus('Calculating driving distance…');
    fetchDrivingRoute(area.hub.lat, area.hub.lon, destLat, destLon).then(route => {
      const miles = route.meters * MILES_PER_METER;
      const minutes = Math.round(route.seconds / 60);
      currentTrip = { miles: miles };

      document.getElementById('tripHubLabel').textContent = area.hub.label;
      document.getElementById('tripDistance').textContent = miles.toFixed(1) + ' mi (one-way)';
      document.getElementById('tripDuration').textContent = minutes + ' min';
      updateTripCost();

      document.getElementById('tripEstimate').classList.add('show');
      setTripStatus('');
    }).catch(() => {
      hideTripEstimate();
      setTripStatus("Couldn't calculate driving distance right now — coverage above is still accurate.");
    });
  }

  document.getElementById('mpgInput').addEventListener('input', updateTripCost);
  document.getElementById('gasPriceInput').addEventListener('input', updateTripCost);

  document.getElementById('checkBtn').addEventListener('click', function() {
    const val = document.getElementById('locInput').value;
    const match = renderResult(matchLocation(val));
    if (match && val.trim()) {
      geocodeText(val).then(coords => {
        showTripEstimate(coords.lat, coords.lon, match);
      }).catch(() => {
        setTripStatus("Couldn't pinpoint that location for a distance estimate — coverage above is still accurate.");
      });
    }
  });

  document.getElementById('locInput').addEventListener('keydown', function(e) {
    if (e.key === 'Enter') {
      document.getElementById('checkBtn').click();
    }
  });

  document.getElementById('geoBtn').addEventListener('click', function() {
    const box = document.getElementById('checkerResult');
    const title = document.getElementById('resultTitle');
    const body = document.getElementById('resultBody');

    if (!navigator.geolocation) {
      box.classList.add('show');
      box.classList.remove('in-area');
      box.classList.add('out-area');
      hideTripEstimate();
      title.textContent = "Location isn't available in this browser";
      body.textContent = "Please enter your ZIP code or city instead.";
      return;
    }

    box.classList.add('show');
    box.classList.remove('in-area', 'out-area');
    hideTripEstimate();
    title.textContent = "Finding your location…";
    body.textContent = "";

    navigator.geolocation.getCurrentPosition(pos => {
      const lat = pos.coords.latitude, lon = pos.coords.longitude;
      fetchWithTimeout("https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=" + lat + "&lon=" + lon + "&zoom=10")
        .then(r => r.json())
        .then(data => {
          const addr = data.address || {};
          const place = addr.city || addr.town || addr.village || addr.county || "";
          const zip = addr.postcode || "";
          const query = (place + " " + zip).trim();
          const match = renderResult(matchLocation(query || place), "near " + (place || "your location"));
          document.getElementById('locInput').value = place;
          if (match) {
            showTripEstimate(lat, lon, match);
          }
        })
        .catch(() => {
          box.classList.remove('in-area');
          box.classList.add('out-area');
          title.textContent = "Couldn't look up that location";
          body.textContent = "Please enter your ZIP code or city instead.";
        });
    }, () => {
      box.classList.remove('in-area');
      box.classList.add('out-area');
      title.textContent = "Location permission denied";
      body.textContent = "Please enter your ZIP code or city instead.";
    });
  });

  // ---- Quote form ----
  // Note: Verify FormSubmit.co account is configured to route submissions to this email
  const QUOTE_DEST_EMAIL = "info@globalavfl.com";

  document.getElementById('quoteForm').addEventListener('submit', function(e) {
    e.preventDefault();
    const name = document.getElementById('fName').value.trim();
    const zip = document.getElementById('fZip').value.trim();
    const contact = document.getElementById('fContact').value.trim();
    const msg = document.getElementById('fMsg').value.trim();
    const status = document.getElementById('formStatus');
    const submitBtn = document.getElementById('quoteSubmitBtn');

    const subject = "Quote request from " + name + " (" + zip + ")";
    const mailtoFallback = function() {
      const body = "Name: " + name + "\nLocation: " + zip + "\nContact: " + contact + "\n\nProject details:\n" + msg;
      window.location.href = "mailto:" + QUOTE_DEST_EMAIL + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
      status.textContent = "Couldn't send automatically — opening your email app instead.";
    };

    submitBtn.disabled = true;
    status.textContent = "Sending…";

    fetchWithTimeout("https://formsubmit.co/ajax/" + QUOTE_DEST_EMAIL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({ name: name, location: zip, contact: contact, message: msg, _subject: subject })
    }).then(r => {
      if (!r.ok) throw new Error('form submit failed');
      return r.json();
    }).then(() => {
      status.textContent = "Thanks — your request was sent. We'll be in touch shortly.";
      document.getElementById('quoteForm').reset();
    }).catch(mailtoFallback)
      .finally(() => { submitBtn.disabled = false; });
  });
})();
