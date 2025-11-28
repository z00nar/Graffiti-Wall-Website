import React, { useState, useRef, useEffect } from "react";
import "../styles/GraffitiPage.css";
import { ref, onValue, set, push, remove } from 'firebase/database';
import { db } from '../firebase'; // Adjust path


// GraffitiPage: interactive wall where users place short text and stickers.
// Crucial comments below mark input limits, observers, and key handlers.

// Predefined sticker asset paths. Keep these in sync with `public/stickers/`.
const STICKERS = Array.from({ length: 16 }, (_, i) => `/stickers/sticker${i + 1}.png`);



// Small data set used to populate the Tricks section and the modal.
const TRICKS = [
  {
    name: "Kickflip",
    steps: [
      "Foot placement: toes slightly off the board edge",
      "Pop hard, then flick off the corner",
      "Catch with front foot, level out",
      "Land bolts",
    ],
    tips: ["Keep shoulders square", "Flick forward, not down", "Commit to the catch"],
    similar: ["Heelflip", "Varial Kickflip"],
  },
  {
    name: "Heelflip",
    steps: ["Pop with back foot", "Heel flick off the front edge", "Keep hips centered", "Catch and land"],
    tips: ["Front foot slightly angled", "Don't kick down", "Keep weight over board"],
    similar: ["Kickflip", "Inward Heelflip"],
  },
  {
    name: "Ollie",
    steps: ["Back foot pop", "Front foot slide", "Level out mid-air", "Land with knees bent"],
    tips: ["Practice on flat", "Stay loose", "Look where you want to go"],
    similar: ["Nollie", "Fakie Ollie"],
  },
];

// Utility helpers
// clamp: keep `val` inside the inclusive range [min, max]
const clamp = (val, min, max) => Math.min(Math.max(val, min), max);

// Text limit configuration (used by the text input popup)
// - MAX_WORDS: maximum number of words allowed (first N words are kept)
// - MAX_CHARS: maximum number of characters allowed (trimmed as-you-type)
const MAX_WORDS = 7; // keep this small so wall text stays readable
const MAX_CHARS = 20; // safety cap for characters

function GraffitiPage() {
  const wallRef = useRef(null);
  const aboutRef = useRef(null);
  const [items, setItems] = useState([]);
  const [menuPos, setMenuPos] = useState(null); // { x, y } or { sticker }
  const [mode, setMode] = useState(null); // null | "text" | "sticker" | "placing-sticker"
  const [textInput, setTextInput] = useState("");
  const [stickerMenuOpen, setStickerMenuOpen] = useState(false);

  // Form states
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const [comment, setComment] = useState('');

  // Tricks modal
  const [openTrick, setOpenTrick] = useState(null);

  useEffect(() => {
    const itemsRef = ref(db, 'graffiti/items');
    onValue(itemsRef, (snapshot) => {
      const data = snapshot.val();
      const loadedItems = [];
      if (data) {
        Object.entries(data).forEach(([id, item]) => {
          loadedItems.push({ id, ...item });
        });
      }
      setItems(loadedItems);
    });
  }, []);


  // Attach smooth-scroll handlers and set up observers for reveals.
  useEffect(() => {
    const handleNavClick = (e) => {
      if (e.button && e.button !== 0) return;
      const href = e.currentTarget.getAttribute("href");
      if (!href || !href.startsWith("#")) return;
      e.preventDefault();
      const id = href.slice(1);
      const el = document.getElementById(id);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    };

    // Attach smooth-scroll handler to header nav links and footer links
    const navLinks = document.querySelectorAll("a.nav-link, .site-footer .footer-links a");
    navLinks.forEach((a) => a.addEventListener("click", handleNavClick));

    // Binary observer: toggle `.in-view` for general reveal elements (about excluded).
    const animated = Array.from(document.querySelectorAll(".animate-on-scroll")).filter((el) => el.id !== "about");
    const observer = new IntersectionObserver(
      (entries) => entries.forEach((entry) => {
        entry.target.classList.toggle("in-view", entry.isIntersecting);
      }),
      { threshold: 0.12 }
    );
    animated.forEach((el) => observer.observe(el));

    // Continuous observer: map intersectionRatio -> inline transform for the about section
    const aboutEl = aboutRef.current || document.getElementById("about");
    const thresholds = Array.from({ length: 101 }, (_, i) => i / 100);
    let raf = null;
    const aboutObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        const ratio = clamp(entry.intersectionRatio || 0, 0, 1);
        const minScale = 0.88;
        const maxScale = 1.0;
        const scale = minScale + (maxScale - minScale) * ratio;
        const translateY = (1 - ratio) * 40;
        const shadowBase = 6;
        const shadowSpread = 22;
        const shadowOpacity = 0.06 + ratio * 0.16;

        const el = entry.target;
        if (raf) cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => {
          el.style.transform = `translateY(${translateY}px) scale(${scale})`;
          el.style.opacity = "1";
          el.style.boxShadow = `0 ${shadowBase + ratio * shadowSpread}px ${18 + ratio * 42}px rgba(0,0,0,${shadowOpacity})`;
        });
      });
    }, { threshold: thresholds });
    if (aboutEl) aboutObserver.observe(aboutEl);

    // Cleanup: remove event listeners and disconnect observers on unmount
    return () => {
      navLinks.forEach((a) => a.removeEventListener("click", handleNavClick));
      animated.forEach((el) => observer.unobserve(el));
      observer.disconnect();
      if (aboutEl) aboutObserver.unobserve(aboutEl);
      aboutObserver.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  // ESC to close UI + modal
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") {
        setMenuPos(null);
        setStickerMenuOpen(false);
        setMode(null);
        setTextInput("");
        setOpenTrick(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handleWallClick = (e) => {
    const bounds = wallRef.current?.getBoundingClientRect();
    if (!bounds) return;

    if (e.target.closest(".popup-menu, .text-input-popup, .sticker-picker-popup, .wall-item")) return;

    const rawX = e.clientX - bounds.left;
    const rawY = e.clientY - bounds.top;
    const x = clamp(rawX, 8, bounds.width - 180);
    const y = clamp(rawY, 8, bounds.height - 100);

    if (mode === "text") {
      setMenuPos({ x, y });
    } else if (mode === "sticker") {
      return;
    } else {
      setMenuPos({ x, y });
      setMode(null);
      setTextInput("");
      setStickerMenuOpen(false);
    }
  };

  const placeText = () => {
    if (!textInput.trim() || !menuPos) return;
    // enforce limits again before placing
    const trimmed = textInput.trim();
    const words = trimmed.split(/\s+/).filter(Boolean);
    const content = words.slice(0, MAX_WORDS).join(" ").slice(0, MAX_CHARS);
    const xPct = (menuPos.x / wallRef.current.offsetWidth) * 100;
    const yPct = (menuPos.y / wallRef.current.offsetHeight) * 100;

    const itemsRef = ref(db, 'graffiti/items');
    const newRef = push(itemsRef);
    set(newRef, { type: "text", content, xPct, yPct });

    setMenuPos(null);
    setTextInput("");
    setMode(null);
  };

  const handleTextKeyDown = (e) => {
    if (e.key === "Enter") placeText();
  };

  const selectSticker = (src) => {
    setStickerMenuOpen(false);
    setMode("placing-sticker");
    setMenuPos({ sticker: src });
  };

  const placeSticker = (e) => {
    if (mode !== "placing-sticker" || !menuPos?.sticker) return;
    const bounds = wallRef.current?.getBoundingClientRect();
    if (!bounds) return;

    const x = e.clientX - bounds.left;
    const y = e.clientY - bounds.top;
    const xPct = (x / wallRef.current.offsetWidth) * 100;
    const yPct = (y / wallRef.current.offsetHeight) * 100;

    const itemsRef = ref(db, 'graffiti/items');
    const newRef = push(itemsRef);
    set(newRef, { type: "sticker", content: menuPos.sticker, xPct, yPct });

    setMenuPos(null);
    setMode(null);
  };

  const clearWall = () => {
    const itemsRef = ref(db, 'graffiti/items');
    remove(itemsRef);
    setMenuPos(null);
    setMode(null);
    setTextInput("");
    setStickerMenuOpen(false);
  };

  const handleWallClickRouter = (e) => {
    if (mode === "placing-sticker") placeSticker(e);
    else handleWallClick(e);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!email || !name || !subject || !comment) return;
    const message = {
      email,
      name,
      subject,
      comment,
      timestamp: Date.now()
    };
    const messagesRef = ref(db, 'messages');
    push(messagesRef, message);
    setEmail('');
    setName('');
    setSubject('');
    setComment('');
    // Optional: alert('Message sent!');
  };

  return (
    <div className="graffiti-page">
      {/* Header */}
      <header className="site-header">
        <div className="brand">
          <img src="/Favicon.png" alt="Logo" className="brand-logo" />
          <span className="brand-name">Graffiti Wall</span>
        </div>
        <nav className="nav">
          <a href="#wall" className="nav-link">Wall</a>
          <a href="#about" className="nav-link">About</a>
          <a href="#tricks" className="nav-link">Skate tips</a>
        </nav>
      </header>

      {/* Graffiti Wall */}
      <section id="wall" className="graffiti-wall">
        <h2 className="animate-on-scroll">Graffiti Wall</h2>
        <button className="clear-wall-button" onClick={clearWall}>Clear Wall</button>

        <div className="wall-canvas" ref={wallRef} onClick={handleWallClickRouter}>
          <img src="/GraffitiWall.jpg" alt="" className="wall-background" />

          {items.map((item) => (
            <div
              key={item.id}
              className="wall-item"
              style={{ left: `${item.xPct}%`, top: `${item.yPct}%` }}
            >
              {item.type === "text" ? (
                <span>{item.content}</span>
              ) : (
                <img src={item.content} alt="Sticker" />
              )}
            </div>
          ))}

          {menuPos && !mode && (
            <div className="popup-menu" style={{ left: menuPos.x, top: menuPos.y }} onClick={(e) => e.stopPropagation()}>
              <button onClick={() => setMode("text")}>Text</button>
              <button onClick={() => { setStickerMenuOpen(true); setMode("sticker"); }}>Sticker</button>
            </div>
          )}

          {menuPos && mode === "text" && (
            <div className="text-input-popup" style={{ left: menuPos.x, top: menuPos.y }} onClick={(e) => e.stopPropagation()}>
              <input
                type="text"
                value={textInput}
                onChange={(e) => {
                  let v = e.target.value;
                  if (v.length > MAX_CHARS) v = v.slice(0, MAX_CHARS);
                  const words = v.trim().split(/\s+/).filter(Boolean);
                  if (words.length > MAX_WORDS) v = words.slice(0, MAX_WORDS).join(" ");
                  setTextInput(v);
                }}
                onKeyDown={handleTextKeyDown}
                placeholder="Type and press Enter..."
                autoFocus
              />
              <button onClick={placeText}>Place</button>
              <div className="text-counter">
                {Math.min(textInput.trim().split(/\s+/).filter(Boolean).length, MAX_WORDS)}/{MAX_WORDS} words • {textInput.length}/{MAX_CHARS} chars
              </div>
            </div>
          )}

          {stickerMenuOpen && (
            <div className="sticker-picker-popup" style={{ left: menuPos?.x || 100, top: menuPos?.y || 100 }} onClick={(e) => e.stopPropagation()}>
              <div className="sticker-grid">
                {STICKERS.map((src) => (
                  <img key={src} src={src} alt="Sticker" onClick={(e) => { e.stopPropagation(); selectSticker(src); }} />
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Separator */}
      <div className="section-separator" aria-hidden="true">
        <svg viewBox="0 0 1200 80" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M0 40 C150 0 350 80 600 40 C850 0 1050 80 1200 40" stroke="currentColor" strokeWidth="6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>

      {/* About */}
      <section id="about" ref={aboutRef} className="about-section animate-on-scroll">
        <div className="about-container">
          <div className="about-text">
            <div className="about-left-header">
              <h3>About Us</h3>
              <div className="decorative-line" aria-hidden="true"></div>
            </div>
            <p>
              We're a crew of skaters and graffiti nerds who thought: why not mash spray paint and kickflips into one chaotic wall?
              Our mission is simple — make art loud, make skating fun, and never take ourselves too seriously.
            </p>
            <p>Fun fact: we once tried to ollie over a paint bucket. The bucket won.</p>
            <p>
              The mural whispers sideways instructions and occasionally requests spare socks; it means well but gives directions in limericks. If a pigeon offers commentary, smile and nod — it's probably negotiating color palette.
            </p>
            <p>
              Our meeting notes are written in spray and feel like sticky notes left by mischievous clouds. They suggest ambitious plans such as planting neon succulents and teaching the handrails to hum softly at dawn.
            </p>
            <p>
              Someone once tried to translate a stencil into a recipe; the result was edible in theory but philosophically chewy. Please don't feed the mural unless you're prepared for it to critique your shoelaces.
            </p>
            <p>
              Occasionally the graffiti composes polite apologies for its own color choices. We accept these, hand out small trophies, and proceed to skate around the compliments.
            </p>
          </div>
          <div className="about-image">
            <img src="/CrewPhoto.jpg" alt="Crew photo" className="crew-photo" />
          </div>
        </div>
      </section>

      {/* Separator */}
      <div className="section-separator" aria-hidden="true">
        <svg viewBox="0 0 1200 80" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M0 40 C150 80 350 0 600 40 C850 80 1050 0 1200 40" stroke="currentColor" strokeWidth="6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>

      {/* Tricks */}
      <section id="tricks" className="tricks-section">
        <h2 className="animate-on-scroll">Skate tips and tricks</h2>
        <div className="tricks-grid">
          {TRICKS.map((t) => (
            <button key={t.name} className="trick-box" onClick={() => setOpenTrick(t)}>
              {t.name}
            </button>
          ))}
        </div>

        {openTrick && (
          <div className="trick-modal" onClick={() => setOpenTrick(null)}>
            <div className="trick-modal-content" onClick={(e) => e.stopPropagation()}>
              <h3>{openTrick.name}</h3>
              <div className="trick-columns">
                <div>
                  <h4>Steps</h4>
                  <ul>{openTrick.steps.map((s, i) => <li key={i}>{s}</li>)}</ul>
                </div>
                <div>
                  <h4>Tips</h4>
                  <ul>{openTrick.tips.map((s, i) => <li key={i}>{s}</li>)}</ul>
                </div>
                <div>
                  <h4>Similar</h4>
                  <ul>{openTrick.similar.map((s, i) => <li key={i}>{s}</li>)}</ul>
                </div>
              </div>
              <div className="trick-modal-actions">
                <button className="modal-close" onClick={() => setOpenTrick(null)}>Close</button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Separator */}
      <div className="section-separator" aria-hidden="true">
        <svg viewBox="0 0 1200 80" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M0 40 C200 10 400 70 600 40 C800 10 1000 70 1200 40" stroke="currentColor" strokeWidth="6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>

      {/* Footer */}
      <footer className="site-footer">
        <div className="footer-left">
          <div>© {new Date().getFullYear()}</div>
          <div>Graffiti Wall</div>
        </div>
        <div className="footer-links">
          <a href="#wall">Wall</a>
          <a href="#about">About</a>
          <a href="#tricks">Skate tips</a>
          <button>Help</button>
        </div>
        {/* This is where your Form starts */}
        <form className="footer-form" onSubmit={handleSubmit}>
          <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input type="text" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <input type="text" placeholder="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
          <textarea placeholder="Your question or comment" value={comment} onChange={(e) => setComment(e.target.value)}></textarea>
          <button type="submit">Send</button>
        </form>
        {/* This is where your Form ends */}
      </footer>
    </div>
  );
}

export default GraffitiPage;