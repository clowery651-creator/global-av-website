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
  if (ui.menuToggle && ui.mobileMenu) {
    ui.menuToggle.addEventListener('click', function(){
      ui.mobileMenu.classList.toggle('show');
    });

    const mobileLinks = ui.mobileMenu.querySelectorAll('a');
    mobileLinks.forEach(link => {
      link.addEventListener('click', function(){
        ui.mobileMenu.classList.remove('show');
      });
    });

    document.addEventListener('click', function(e){
      if (ui.mobileMenu.classList.contains('show') &&
          !ui.mobileMenu.contains(e.target) &&
          e.target !== ui.menuToggle) {
        ui.mobileMenu.classList.remove('show');
      }
    });
  }

  // ---- Year in footer ----
  if (ui.yearEl) {
    ui.yearEl.textContent = new Date().getFullYear();
  }

  // ---- Cached DOM Elements ----
  const ui = {
    menuToggle: document.getElementById('menuToggle'),
    mobileMenu: document.getElementById('mobileMenu'),
    yearEl: document.getElementById('year'),
    tripEstimate: document.getElementById('tripEstimate'),
    tripStatus: document.getElementById('tripStatus'),
    tripCost: document.getElementById('tripCost'),
    tripDistance: document.getElementById('tripDistance'),
    tripDuration: document.getElementById('tripDuration'),
    tripHubLabel: document.getElementById('tripHubLabel'),
    mpgInput: document.getElementById('mpgInput'),
    gasPriceInput: document.getElementById('gasPriceInput'),
    checkBtn: document.getElementById('checkBtn'),
    locInput: document.getElementById('locInput'),
    geoBtn: document.getElementById('geoBtn'),
    checkerResult: document.getElementById('checkerResult'),
    resultTitle: document.getElementById('resultTitle'),
    resultBody: document.getElementById('resultBody'),
    quoteForm: document.getElementById('quoteForm'),
    fName: document.getElementById('fName'),
    fZip: document.getElementById('fZip'),
    fContact: document.getElementById('fContact'),
    fMsg: document.getElementById('fMsg'),
    formStatus: document.getElementById('formStatus'),
    quoteSubmitBtn: document.getElementById('quoteSubmitBtn')
  };

  // ---- Service area dataset ----
  const SERVICE_AREAS = [
    {
      region: "Tampa Bay Metro",
      zipPrefixes: new Set(["335","336","337"]),
      cities: ["tampa","st petersburg","saint petersburg","clearwater","brandon","riverview","wesley chapel",
        "land o lakes","lutz","carrollwood","town n country","temple terrace","plant city","valrico","seffner",
        "lithia","ruskin","apollo beach","sun city center","largo","pinellas park","dunedin","palm harbor",
        "oldsmar","safety harbor","new port richey","trinity","odessa","zephyrhills"],
      hub: { lat: 27.9506, lon: -82.4572, label: "our Tampa hub" }
    },
    {
      region: "Greater Orlando / Central Florida",
      zipPrefixes: new Set(["327","328","347"]),
      cities: ["orlando","winter park","winter garden","kissimmee","sanford","lake mary","altamonte springs",
        "apopka","ocoee","windermere","winter springs","oviedo","casselberry","longwood","clermont","celebration",
        "lake nona","dr phillips","doctor phillips"],
      hub: { lat: 28.5383, lon: -81.3792, label: "our Orlando hub" }
    },
    {
      region: "Jacksonville / Northeast Florida",
      zipPrefixes: new Set(["320","322"]),
      cities: ["jacksonville","jacksonville beach","ponte vedra beach","st augustine","saint augustine",
        "orange park","fleming island","fernandina beach","nocatee","middleburg","green cove springs",
        "neptune beach","atlantic beach"],
      hub: { lat: 30.3322, lon: -81.6557, label: "our Jacksonville hub" }
    },
    {
      region: "Sarasota / Bradenton (secondary coverage)",
      zipPrefixes: new Set(["342","341"]),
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
      const match = SERVICE_AREAS.find(area => area.zipPrefixes.has(prefix));
      if (match) return match;
      return { outOfArea: true, inputZip: zipMatch[0] };
    }

    const cityMatch = SERVICE_AREAS.find(area =>
      area.cities.some(city => q.includes(city))
    );
    return cityMatch || { outOfArea: true };
  }

  function renderResult(match, sourceLabel) {
    ui.checkerResult.classList.add('show');
    hideTripEstimate();

    if (!match) {
      ui.checkerResult.className = 'show out-area';
      ui.resultTitle.textContent = "Enter a ZIP code or city";
      ui.resultBody.textContent = "Try a Florida ZIP code (e.g. 33610) or a city name like Tampa, Orlando, or Jacksonville.";
      return null;
    }

    if (match.outOfArea) {
      ui.checkerResult.className = 'show out-area';
      ui.resultTitle.textContent = "Outside our primary service area";
      ui.resultBody.textContent = "We focus on Tampa Bay, Orlando, Jacksonville, and Sarasota/Bradenton, but we do take on larger commercial and institutional projects statewide. Call (813) 458-8900 or send a quote request below and we'll let you know.";
      return null;
    }

    ui.checkerResult.className = 'show in-area';
    ui.resultTitle.textContent = "Good news — we cover " + match.region + (sourceLabel ? " (" + sourceLabel + ")" : "");
    ui.resultBody.textContent = "Send a quote request below with your project details, or call (813) 458-8900 to talk to our team directly.";
    return match;
  }

  // ---- Travel mileage & gas cost estimate ----
  const MILES_PER_METER = 1 / 1609.34;
  let currentTrip = null; // { miles }

  function hideTripEstimate() {
    ui.tripEstimate.classList.remove('show');
    ui.tripStatus.textContent = '';
    currentTrip = null;
  }

  function setTripStatus(msg) {
    ui.tripStatus.textContent = msg;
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
    const mpg = parseFloat(ui.mpgInput.value) || 18;
    const price = parseFloat(ui.gasPriceInput.value) || 0;
    const roundTripMiles = currentTrip.miles * 2;
    const gallons = roundTripMiles / mpg;
    const cost = gallons * price;
    ui.tripCost.textContent = '$' + cost.toFixed(2) +
      ' (' + roundTripMiles.toFixed(1) + ' mi round trip)';
  }

  function showTripEstimate(destLat, destLon, area) {
    setTripStatus('Calculating driving distance…');
    fetchDrivingRoute(area.hub.lat, area.hub.lon, destLat, destLon).then(route => {
      const miles = route.meters * MILES_PER_METER;
      const minutes = Math.round(route.seconds / 60);
      currentTrip = { miles: miles };

      ui.tripHubLabel.textContent = area.hub.label;
      ui.tripDistance.textContent = miles.toFixed(1) + ' mi (one-way)';
      ui.tripDuration.textContent = minutes + ' min';
      updateTripCost();

      ui.tripEstimate.classList.add('show');
      setTripStatus('');
    }).catch(() => {
      hideTripEstimate();
      setTripStatus("Couldn't calculate driving distance right now — coverage above is still accurate.");
    });
  }

  ui.mpgInput.addEventListener('input', updateTripCost);
  ui.gasPriceInput.addEventListener('input', updateTripCost);

  ui.checkBtn.addEventListener('click', function() {
    const val = ui.locInput.value;
    const match = renderResult(matchLocation(val));
    if (match && val.trim()) {
      geocodeText(val).then(coords => {
        showTripEstimate(coords.lat, coords.lon, match);
      }).catch(() => {
        setTripStatus("Couldn't pinpoint that location for a distance estimate — coverage above is still accurate.");
      });
    }
  });

  ui.locInput.addEventListener('keydown', function(e) {
    if (e.key === 'Enter') {
      ui.checkBtn.click();
    }
  });

  ui.geoBtn.addEventListener('click', function() {
    if (!navigator.geolocation) {
      ui.checkerResult.className = 'show out-area';
      hideTripEstimate();
      ui.resultTitle.textContent = "Location isn't available in this browser";
      ui.resultBody.textContent = "Please enter your ZIP code or city instead.";
      return;
    }

    ui.checkerResult.className = 'show';
    hideTripEstimate();
    ui.resultTitle.textContent = "Finding your location…";
    ui.resultBody.textContent = "";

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
          ui.locInput.value = place;
          if (match) {
            showTripEstimate(lat, lon, match);
          }
        })
        .catch(() => {
          ui.checkerResult.className = 'show out-area';
          ui.resultTitle.textContent = "Couldn't look up that location";
          ui.resultBody.textContent = "Please enter your ZIP code or city instead.";
        });
    }, () => {
      ui.checkerResult.className = 'show out-area';
      ui.resultTitle.textContent = "Location permission denied";
      ui.resultBody.textContent = "Please enter your ZIP code or city instead.";
    });
  });

  // ---- Quote form ----
  // Note: Verify FormSubmit.co account is configured to route submissions to this email
  const QUOTE_DEST_EMAIL = "info@globalavfl.com";

  ui.quoteForm.addEventListener('submit', function(e) {
    e.preventDefault();
    const name = ui.fName.value.trim();
    const zip = ui.fZip.value.trim();
    const contact = ui.fContact.value.trim();
    const msg = ui.fMsg.value.trim();

    const subject = "Quote request from " + name + " (" + zip + ")";
    const mailtoFallback = function() {
      const body = "Name: " + name + "\nLocation: " + zip + "\nContact: " + contact + "\n\nProject details:\n" + msg;
      window.location.href = "mailto:" + QUOTE_DEST_EMAIL + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
      ui.formStatus.textContent = "Couldn't send automatically — opening your email app instead.";
    };

    ui.quoteSubmitBtn.disabled = true;
    ui.formStatus.textContent = "Sending…";

    fetchWithTimeout("https://formsubmit.co/ajax/" + QUOTE_DEST_EMAIL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({ name: name, location: zip, contact: contact, message: msg, _subject: subject })
    }).then(r => {
      if (!r.ok) throw new Error('form submit failed');
      return r.json();
    }).then(() => {
      ui.formStatus.textContent = "Thanks — your request was sent. We'll be in touch shortly.";
      ui.quoteForm.reset();
    }).catch(mailtoFallback)
      .finally(() => { ui.quoteSubmitBtn.disabled = false; });
  });
})();
