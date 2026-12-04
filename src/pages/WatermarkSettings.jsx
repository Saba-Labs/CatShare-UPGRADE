import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { MdArrowBack, MdWarning, MdOutlineHome } from "react-icons/md";
import { MdCircle } from "react-icons/md";
import "../components/SettingsDesktop.css";

import { safeGetFromStorage, safeSetInStorage } from "../utils/safeStorage";
import { logWatermarkApplied } from "../config/analyticsEvents";
import { useAuth } from "../context/AuthContext";
import { useSubscription } from "../context/SubscriptionContext";
import { FREE_WATERMARK_TEXT } from "../config/freeTierLimits";
import {
  getEffectiveWatermarkText,
  getEffectiveWatermarkPosition,
} from "../utils/freeTierWatermark";
import PopupLayer from "../components/PopupLayer";

export default function WatermarkSettings() {
  const { user } = useAuth();
  const { isPro, refresh } = useSubscription();
  const navigate = useNavigate();
  const [showWatermark, setShowWatermark] = useState(() => {
    return safeGetFromStorage("showWatermark", true);
  });
  const [watermarkText, setWatermarkText] = useState(() => {
    return safeGetFromStorage("watermarkText", "Created using CatShare");
  });
  const [editingWatermarkText, setEditingWatermarkText] = useState(watermarkText);
  const [watermarkPosition, setWatermarkPosition] = useState(() => {
    return safeGetFromStorage("watermarkPosition", "bottom-left");
  });
  const [hasChanges, setHasChanges] = useState(false);
  const [initialShowWatermark] = useState(() => {
    return safeGetFromStorage("showWatermark", true);
  });
  const [initialWatermarkText] = useState(() => {
    return safeGetFromStorage("watermarkText", "Created using CatShare");
  });
  const [initialWatermarkPosition] = useState(() => {
    return safeGetFromStorage("watermarkPosition", "bottom-left");
  });
  const [renderBoxVisible, setRenderBoxVisible] = useState(false);
  const renderBoxRef = useRef(null);
  const [showRenderConfirm, setShowRenderConfirm] = useState(false);

  const displayWatermarkText = getEffectiveWatermarkText(isPro);
  const displayWatermarkPosition = getEffectiveWatermarkPosition(isPro);

  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

  // Migration logic handled here to ensure it moves to bottom-left if it was bottom-center
  useEffect(() => {
    // Update watermark position from bottom-center to bottom-left
    const positionValue = localStorage.getItem("watermarkPosition");
    if (positionValue === '"bottom-center"' || positionValue === 'bottom-center') {
      safeSetInStorage("watermarkPosition", "bottom-left");
      setWatermarkPosition("bottom-left");
    }
  }, []);

  useEffect(() => {
    setEditingWatermarkText(watermarkText);
  }, [watermarkText]);

  // Track changes to watermark settings
  useEffect(() => {
    const toggleChanged = showWatermark !== initialShowWatermark;
    const textChanged = watermarkText !== initialWatermarkText;
    const positionChanged = watermarkPosition !== initialWatermarkPosition;
    setHasChanges(toggleChanged || textChanged || positionChanged);
  }, [showWatermark, watermarkText, watermarkPosition, initialShowWatermark, initialWatermarkText, initialWatermarkPosition]);

  // Listen for render completion to reset changes
  useEffect(() => {
    const handleRenderComplete = () => {
      setHasChanges(false);
      setRenderBoxVisible(false);
    };
    window.addEventListener("renderComplete", handleRenderComplete);
    return () => window.removeEventListener("renderComplete", handleRenderComplete);
  }, []);

  // Reset renderBoxVisible when render box is not shown
  useEffect(() => {
    if (!hasChanges) {
      setRenderBoxVisible(false);
    }
  }, [hasChanges]);

  // Track if Render All Images box is visible in viewport
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        setRenderBoxVisible(entry.isIntersecting);
      },
      { threshold: 0.01 }
    );

    if (renderBoxRef.current) {
      observer.observe(renderBoxRef.current);
    }

    return () => {
      if (renderBoxRef.current) {
        observer.unobserve(renderBoxRef.current);
      } else {
        observer.disconnect();
      }
    };
  }, [renderBoxRef]);

  const handleWatermarkToggle = (value) => {
    // Local state update
    setShowWatermark(value);
    safeSetInStorage("showWatermark", value);
    logWatermarkApplied(value ? "enabled" : "disabled");
    window.dispatchEvent(new CustomEvent("watermarkChanged", { detail: { value } }));

    // Strict cloud sync (definitions/settings)
    const strictOnline = localStorage.getItem("strictOnlineMode::device") === "true";
    if (!strictOnline || !user?.uid) return;

    (async () => {
      try {
        const { syncUserSettings } = await import("../services/supabaseSync");
        const currency = localStorage.getItem("defaultCurrency") || "INR";
        const priceUnits = safeGetFromStorage("priceFieldUnits", ["/ piece", "/ dozen", "/ set", "/ kg"]);
        const customCurrencies = safeGetFromStorage("customCurrencies", {});

        const res = await syncUserSettings(user.uid, {
          watermark_enabled: !!value,
          watermark_text: watermarkText,
          currency,
          price_units: priceUnits,
          data: {
            watermarkPosition,
            customCurrencies,
          },
        });

        if (res.success) {
          window.dispatchEvent(new CustomEvent("strict-refresh-from-cloud"));
        } else {
          console.warn("⚠️ Failed to sync watermark settings:", res.error);
        }
      } catch (e) {
        console.error("❌ Watermark cloud sync failed:", e);
      }
    })();
  };

  const handleSaveWatermarkText = () => {
    if (!isPro) return;
    const trimmedText = editingWatermarkText.trim();
    if (trimmedText.length === 0) {
      setEditingWatermarkText(watermarkText);
      return;
    }
    setWatermarkText(trimmedText);
    safeSetInStorage("watermarkText", trimmedText);
    logWatermarkApplied("text_changed", { textLength: trimmedText.length });
    window.dispatchEvent(new CustomEvent("watermarkTextChanged", { detail: { text: trimmedText } }));

    const strictOnline = localStorage.getItem("strictOnlineMode::device") === "true";
    if (!strictOnline || !user?.uid) return;

    (async () => {
      try {
        const { syncUserSettings } = await import("../services/supabaseSync");
        const currency = localStorage.getItem("defaultCurrency") || "INR";
        const priceUnits = safeGetFromStorage("priceFieldUnits", ["/ piece", "/ dozen", "/ set", "/ kg"]);
        const customCurrencies = safeGetFromStorage("customCurrencies", {});

        const res = await syncUserSettings(user.uid, {
          watermark_enabled: !!showWatermark,
          watermark_text: trimmedText,
          currency,
          price_units: priceUnits,
          data: {
            watermarkPosition,
            customCurrencies,
          },
        });

        if (res.success) {
          window.dispatchEvent(new CustomEvent("strict-refresh-from-cloud"));
        } else {
          console.warn("⚠️ Failed to sync watermark text to cloud:", res.error);
        }
      } catch (e) {
        console.error("❌ Watermark text cloud sync failed:", e);
      }
    })();
  };

  const handleResetWatermarkText = () => {
    if (!isPro) return;
    const defaultText = FREE_WATERMARK_TEXT;
    setWatermarkText(defaultText);
    setEditingWatermarkText(defaultText);
    safeSetInStorage("watermarkText", defaultText);
    logWatermarkApplied("text_reset");
    window.dispatchEvent(new CustomEvent("watermarkTextChanged", { detail: { text: defaultText } }));

    const strictOnline = localStorage.getItem("strictOnlineMode::device") === "true";
    if (!strictOnline || !user?.uid) return;

    (async () => {
      try {
        const { syncUserSettings } = await import("../services/supabaseSync");
        const currency = localStorage.getItem("defaultCurrency") || "INR";
        const priceUnits = safeGetFromStorage("priceFieldUnits", ["/ piece", "/ dozen", "/ set", "/ kg"]);
        const customCurrencies = safeGetFromStorage("customCurrencies", {});

        const res = await syncUserSettings(user.uid, {
          watermark_enabled: !!showWatermark,
          watermark_text: defaultText,
          currency,
          price_units: priceUnits,
          data: {
            watermarkPosition,
            customCurrencies,
          },
        });

        if (res.success) {
          window.dispatchEvent(new CustomEvent("strict-refresh-from-cloud"));
        } else {
          console.warn("⚠️ Failed to sync watermark reset to cloud:", res.error);
        }
      } catch (e) {
        console.error("❌ Watermark reset cloud sync failed:", e);
      }
    })();
  };

  const handlePositionChange = (position) => {
    if (!isPro) return;
    setWatermarkPosition(position);
    safeSetInStorage("watermarkPosition", position);
    logWatermarkApplied("position_changed", { position });
    window.dispatchEvent(new CustomEvent("watermarkPositionChanged", { detail: { position } }));

    const strictOnline = localStorage.getItem("strictOnlineMode::device") === "true";
    if (!strictOnline || !user?.uid) return;

    (async () => {
      try {
        const { syncUserSettings } = await import("../services/supabaseSync");
        const currency = localStorage.getItem("defaultCurrency") || "INR";
        const priceUnits = safeGetFromStorage("priceFieldUnits", ["/ piece", "/ dozen", "/ set", "/ kg"]);
        const customCurrencies = safeGetFromStorage("customCurrencies", {});

        const res = await syncUserSettings(user.uid, {
          watermark_enabled: !!showWatermark,
          watermark_text: watermarkText,
          currency,
          price_units: priceUnits,
          data: {
            watermarkPosition: position,
            customCurrencies,
          },
        });

        if (res.success) {
          window.dispatchEvent(new CustomEvent("strict-refresh-from-cloud"));
        } else {
          console.warn("⚠️ Failed to sync watermark position to cloud:", res.error);
        }
      } catch (e) {
        console.error("❌ Watermark position cloud sync failed:", e);
      }
    })();
  };

  // Shared desktop card treatment. The sd-card class supplies the design-system values;
  // the lg: utilities repeat the same values so the Tailwind mobile classes cannot fight them.
  const desktopCard =
    "sd-card bg-white rounded-lg border border-gray-200 shadow-sm p-5 lg:rounded-[14px] lg:border-[#e1e6ed] lg:p-[20px_22px] lg:shadow-[0_1px_2px_rgba(15,23,42,0.04)]";

  return (
    <div className="sd-page wm-settings w-full h-screen flex flex-col bg-gradient-to-b from-white to-gray-100 relative lg:bg-none lg:bg-[#f6f8fc]">
      {/* Status bar placeholder */}
      <div className="sticky top-0 h-[40px] bg-black z-50"></div>

      {/* Desktop Header */}
      <header className="hidden lg:flex sd-header">
        <div className="sd-header__main">
          <nav className="sd-crumbs" aria-label="Breadcrumb">
            <button type="button" onClick={() => navigate("/settings")}>
              Settings
            </button>
            <span aria-hidden="true">›</span>
            <span>Watermark</span>
          </nav>
          <h1 className="sd-title">Watermark</h1>
          <p className="sd-subtitle">Display custom text on all product images and previews</p>
        </div>
        <div className="sd-header__actions">
          <button
            type="button"
            onClick={() => navigate("/")}
            className="sd-btn sd-btn--ghost"
            title="Go to Home"
          >
            <MdOutlineHome size={18} />
            Home
          </button>
        </div>
      </header>

      {/* Header */}
      <header className="lg:hidden sticky top-[40px] z-40 bg-white/80 backdrop-blur-sm border-b border-gray-200 h-14 flex items-center gap-3 px-4 relative">
        <button
          onClick={() => navigate("/settings")}
          className="w-8 h-8 shrink-0 flex items-center justify-center text-gray-700 hover:bg-gray-200 rounded-md transition"
          aria-label="Back"
          title="Back to Settings"
        >
          <MdArrowBack size={24} />
        </button>
        <h1 className="text-xl font-bold flex-1 text-center">Watermark</h1>
        <button
          onClick={() => navigate("/")}
          className="w-8 h-8 flex items-center justify-center rounded-md text-gray-700 hover:bg-gray-200 transition"
          title="Go to Home"
        >
          <MdOutlineHome size={24} />
        </button>
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto px-4 py-6 pb-24 lg:p-0">
        <div className="sd-body">
          {/* Mobile: single stacked column. Desktop: controls on the left, live preview on the right. */}
          <div className="flex flex-col gap-4 w-full max-w-4xl mx-auto lg:grid lg:max-w-none lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-x-6 lg:gap-y-4">
            {/* Left column (contents on mobile so its children stay in the stack) */}
            <div className="contents lg:flex lg:flex-col lg:gap-4 lg:col-start-1 lg:row-start-1 lg:min-w-0">
              <p className="text-gray-600 text-sm lg:hidden">
                Display custom text on all product images and previews
              </p>

              {!isPro && (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-950">
                  <strong>Free plan:</strong> watermark text is fixed to &quot;{FREE_WATERMARK_TEXT}&quot; and
                  position is fixed to bottom-left. Upgrade to Pro in Pricing to customize text and placement.
                </div>
              )}

              {/* Toggle */}
              <div className={desktopCard}>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-gray-800 flex items-center gap-2">
                    <MdCircle size={12} className={showWatermark ? "text-green-500" : "text-red-500"} />
                    {showWatermark ? "Enabled" : "Disabled"}
                  </span>
                  <button
                    role="switch"
                    aria-checked={!!showWatermark}
                    onClick={() => handleWatermarkToggle(!showWatermark)}
                    className={`relative inline-flex h-10 w-16 items-center rounded-full transition-colors lg:h-[26px] lg:w-[46px] lg:shrink-0 ${
                      showWatermark ? "bg-blue-600" : "bg-gray-300 lg:bg-[#cbd5e1]"
                    }`}
                  >
                    <span
                      className={`inline-block h-8 w-8 transform rounded-full bg-white transition-transform lg:h-5 lg:w-5 lg:shadow-[0_1px_3px_rgba(15,23,42,0.2)] ${
                        showWatermark ? "translate-x-8 lg:translate-x-[23px]" : "translate-x-1 lg:translate-x-[3px]"
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* Status */}
              <div className="p-4 bg-blue-50 rounded-lg border border-blue-200">
                <p className="text-xs text-blue-900">
                  <span className="font-semibold">Status:</span>{" "}
                  <span className={`${showWatermark ? "text-green-600 font-medium" : "text-red-600 font-medium"} flex items-center gap-1.5 inline-flex`}>
                    <MdCircle size={10} className={showWatermark ? "text-green-500" : "text-red-500"} />
                    {showWatermark ? "Enabled" : "Disabled"}
                  </span>
                </p>
                <p className="text-xs text-blue-800 mt-2">
                  {showWatermark
                    ? "Watermark will appear on all exported images and in previews"
                    : "Watermark is hidden on all content"}
                </p>
              </div>

              {/* Warning about export images */}
              {/* Watermark Text Editor - Only visible when enabled */}
              {showWatermark && (
                <div className={desktopCard}>
                  <label className="block text-sm font-medium text-gray-800 mb-2">Watermark Text</label>
                  <input
                    type="text"
                    value={isPro ? editingWatermarkText : FREE_WATERMARK_TEXT}
                    onChange={(e) => setEditingWatermarkText(e.target.value)}
                    placeholder="Enter watermark text"
                    disabled={!isPro}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent text-sm mb-2 disabled:bg-gray-100 disabled:text-gray-600 lg:h-10 lg:py-0 lg:rounded-[9px] lg:border-[#dce3ee] lg:bg-[#f8faff] lg:text-[14px] lg:text-[#18243a]"
                  />
                  <p className="text-xs text-gray-500 mb-3">
                    Current: <span className="font-mono">{isPro ? watermarkText : FREE_WATERMARK_TEXT}</span>
                  </p>

                  {/* Action Buttons */}
                  <div className="flex gap-2">
                    <button
                      onClick={handleSaveWatermarkText}
                      disabled={!isPro || editingWatermarkText.trim() === ""}
                      className="flex-1 px-3 py-2 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 transition disabled:bg-gray-300 disabled:cursor-not-allowed font-medium lg:h-10 lg:py-0 lg:rounded-[9px] lg:text-[13px] lg:font-semibold"
                    >
                      Save Changes
                    </button>
                    <button
                      onClick={handleResetWatermarkText}
                      disabled={!isPro}
                      className="flex-1 px-3 py-2 bg-gray-200 text-gray-800 text-sm rounded-lg hover:bg-gray-300 transition font-medium disabled:opacity-50 lg:h-10 lg:py-0 lg:rounded-[9px] lg:border lg:border-[#dce3ee] lg:bg-white lg:text-[13px] lg:font-semibold lg:text-[#33415c] lg:hover:bg-[#f4f7fb]"
                    >
                      Reset to Default
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Position Selector (right column on desktop, sticky so the preview stays in view) */}
            {showWatermark && (
              <div className={`${desktopCard} lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:self-start lg:sticky lg:top-6`}>
                <label className="block text-sm font-medium text-gray-800 mb-3">Position</label>
                <p className="text-xs text-gray-600 mb-3">Click on the position buttons on the image preview</p>

                {/* Position Preview Image with Buttons */}
                <div className="relative mx-auto bg-gradient-to-br from-gray-100 to-gray-200 rounded-lg overflow-hidden border-2 border-gray-300 mb-3 max-w-[280px] lg:max-w-none" style={{ aspectRatio: "1/1", width: "100%" }}>
                  {/* Sample product image preview */}
                  <img
                    src="https://cdn.builder.io/api/v1/image/assets%2F9de8f88039f043c2bb2e12760a839fad%2F7f2e888f655c4a6d8e8d286a6b93b85a?format=webp&width=800&height=1200"
                    alt="Sample product"
                    className="w-full h-full object-cover"
                    style={{ transform: "scale(1.05)" }}
                  />

                  {/* Watermark Text Preview at Selected Position */}
                  <div
                    style={{
                      position: "absolute",
                      fontSize: "10px",
                      fontFamily: "Arial, sans-serif",
                      fontWeight: 500,
                      letterSpacing: "0.5px",
                      color: "rgba(128, 128, 128, 0.85)",
                      textShadow: "none",
                      pointerEvents: "none",
                      zIndex: 3,
                      ...(displayWatermarkPosition === "top-left" && { top: 10, left: 10, transform: "none" }),
                      ...(displayWatermarkPosition === "top-center" && { top: 10, left: "50%", transform: "translateX(-50%)" }),
                      ...(displayWatermarkPosition === "top-right" && { top: 10, right: 10, left: "auto", transform: "none" }),
                      ...(displayWatermarkPosition === "middle-left" && { top: "50%", left: 10, transform: "translateY(-50%)" }),
                      ...(displayWatermarkPosition === "middle-center" && { top: "50%", left: "50%", transform: "translate(-50%, -50%)" }),
                      ...(displayWatermarkPosition === "middle-right" && { top: "50%", right: 10, left: "auto", transform: "translateY(-50%)" }),
                      ...(displayWatermarkPosition === "bottom-left" && { bottom: 10, left: 10, transform: "none" }),
                      ...(displayWatermarkPosition === "bottom-center" && { bottom: 10, left: "50%", transform: "translateX(-50%)" }),
                      ...(displayWatermarkPosition === "bottom-right" && { bottom: 10, right: 10, left: "auto", transform: "none" }),
                    }}
                  >
                    {displayWatermarkText}
                  </div>

                  {/* Top Left Position Button */}
                  <button
                    type="button"
                    disabled={!isPro}
                    onClick={() => handlePositionChange("top-left")}
                    className={`absolute top-1 left-1 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                      displayWatermarkPosition === "top-left"
                        ? "hidden"
                        : "bg-gray-400 text-white hover:bg-gray-500"
                    }`}
                    title="Top Left"
                  >
                    ↖
                  </button>

                  {/* Top Center Position Button */}
                  <button
                    type="button"
                    disabled={!isPro}
                    onClick={() => handlePositionChange("top-center")}
                    className={`absolute top-1 left-1/2 -translate-x-1/2 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                      displayWatermarkPosition === "top-center"
                        ? "hidden"
                        : "bg-gray-400 text-white hover:bg-gray-500"
                    }`}
                    title="Top Center"
                  >
                    ⬆
                  </button>

                  {/* Top Right Position Button */}
                  <button
                    type="button"
                    disabled={!isPro}
                    onClick={() => handlePositionChange("top-right")}
                    className={`absolute top-1 right-1 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                      displayWatermarkPosition === "top-right"
                        ? "hidden"
                        : "bg-gray-400 text-white hover:bg-gray-500"
                    }`}
                    title="Top Right"
                  >
                    ↗
                  </button>

                  {/* Middle Left Position Button */}
                  <button
                    type="button"
                    disabled={!isPro}
                    onClick={() => handlePositionChange("middle-left")}
                    className={`absolute top-1/2 -translate-y-1/2 left-1 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                      displayWatermarkPosition === "middle-left"
                        ? "hidden"
                        : "bg-gray-400 text-white hover:bg-gray-500"
                    }`}
                    title="Middle Left"
                  >
                    ⬅
                  </button>

                  {/* Middle Center Position Button */}
                  <button
                    type="button"
                    disabled={!isPro}
                    onClick={() => handlePositionChange("middle-center")}
                    className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                      displayWatermarkPosition === "middle-center"
                        ? "hidden"
                        : "bg-gray-400 text-white hover:bg-gray-500"
                    }`}
                    title="Middle Center"
                  >
                    ●
                  </button>

                  {/* Middle Right Position Button */}
                  <button
                    type="button"
                    disabled={!isPro}
                    onClick={() => handlePositionChange("middle-right")}
                    className={`absolute top-1/2 -translate-y-1/2 right-1 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                      displayWatermarkPosition === "middle-right"
                        ? "hidden"
                        : "bg-gray-400 text-white hover:bg-gray-500"
                    }`}
                    title="Middle Right"
                  >
                    ➡
                  </button>

                  {/* Bottom Left Position Button */}
                  <button
                    type="button"
                    disabled={!isPro}
                    onClick={() => handlePositionChange("bottom-left")}
                    className={`absolute bottom-1 left-1 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                      displayWatermarkPosition === "bottom-left"
                        ? "hidden"
                        : "bg-gray-400 text-white hover:bg-gray-500"
                    }`}
                    title="Bottom Left"
                  >
                    ↙
                  </button>

                  {/* Bottom Center Position Button */}
                  <button
                    type="button"
                    disabled={!isPro}
                    onClick={() => handlePositionChange("bottom-center")}
                    className={`absolute bottom-1 left-1/2 -translate-x-1/2 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                      displayWatermarkPosition === "bottom-center"
                        ? "hidden"
                        : "bg-gray-400 text-white hover:bg-gray-500"
                    }`}
                    title="Bottom Center"
                  >
                    ⬇
                  </button>

                  {/* Bottom Right Position Button */}
                  <button
                    type="button"
                    disabled={!isPro}
                    onClick={() => handlePositionChange("bottom-right")}
                    className={`absolute bottom-1 right-1 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                      displayWatermarkPosition === "bottom-right"
                        ? "hidden"
                        : "bg-gray-400 text-white hover:bg-gray-500"
                    }`}
                    title="Bottom Right"
                  >
                    ↘
                  </button>
                </div>

                <p className="text-xs text-gray-500 text-center">
                  Current: <span className="font-medium capitalize">{displayWatermarkPosition.replace("-", " ")}</span>
                </p>
              </div>
            )}

            {/* Left column, second row on desktop (contents on mobile) */}
            <div className="contents lg:flex lg:flex-col lg:gap-4 lg:col-start-1 lg:row-start-2 lg:min-w-0">
              {/* Render Images Box - Only visible when changes are made */}
              {hasChanges && (
                <div ref={renderBoxRef} className="p-4 bg-red-50 rounded-lg border border-red-200">
                  <p className="text-xs text-red-900 mb-3">
                    <span className="font-semibold">✓ Changes Detected</span>
                  </p>
                  <p className="text-xs text-red-800 mb-3">
                    You've made changes to your watermark settings. Click below to render all images and apply these changes to your shared images.
                  </p>
                  <button
                    onClick={() => {
                      setShowRenderConfirm(true);
                    }}
                    className="w-full px-4 py-2 bg-red-900 text-white text-sm rounded-lg hover:bg-red-950 transition font-medium"
                  >
                    Render All Images
                  </button>
                </div>
              )}

              {showWatermark && (
                <div className="p-4 bg-amber-50 rounded-lg border border-amber-200">
                  <p className="text-xs text-amber-900">
                    <span className="font-semibold">⚠️ Note about Shared Images:</span>
                  </p>
                  <p className="text-xs text-amber-800 mt-2">
                    Other previews will show watermark changes immediately. However, to see watermark changes in your shared images, you need to <span className="font-semibold">render all images</span> again. Shared images will only update after rendering.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Floating Render Button - Visible only when changes are detected and render box is not visible */}
      {hasChanges && !renderBoxVisible && (
        <div className="fixed bottom-6 right-6 z-40 group">
          <button
            onClick={() => {
              setShowRenderConfirm(true);
            }}
            title="Watermark changes won't appear on shared images until rendered"
            className="px-4 py-3 bg-red-900 text-white text-sm rounded-lg hover:bg-red-950 transition font-medium shadow-lg hover:shadow-xl flex items-center gap-2"
          >
            <MdWarning size={18} />
            <span>Render</span>
          </button>
          <div className="absolute bottom-full right-0 mb-2 bg-gray-800 text-white text-xs rounded-lg p-3 max-w-xs hidden group-hover:block pointer-events-none whitespace-normal">
            <p className="font-semibold mb-1">Why render now?</p>
            <p>Watermark changes only appear on shared images after rendering. Previews update immediately, but shared content needs to be rendered.</p>
          </div>
        </div>
      )}

      {/* Render Confirmation Modal */}
      {showRenderConfirm && (
        <PopupLayer>
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 backdrop-blur-sm px-4">
          <div className="bg-white border border-gray-100 p-6 rounded-2xl shadow-2xl w-full max-w-sm text-center">
            <p className="text-lg font-medium text-gray-800 mb-4">Render all product images?</p>

            <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-4 text-left">
              <p className="text-sm font-semibold text-red-900 mb-2">Why render now?</p>
              <ul className="text-xs text-red-800 space-y-1">
                <li>• Your watermark changes won't appear on shared images until rendered</li>
                <li>• Previews update immediately, but shared images need rendering</li>
                <li>• This ensures customers see your updated watermark</li>
              </ul>
            </div>

            <p className="text-sm text-gray-600 mb-4">
              This will apply all watermark changes to your shared images.
            </p>

            <div className="flex justify-center gap-4">
              <button
                className="px-5 py-2 rounded-full bg-red-900 text-white font-medium shadow hover:bg-red-950 transition"
                onClick={() => {
                  setShowRenderConfirm(false);
                  window.dispatchEvent(new CustomEvent("requestRenderAllPNGs"));
                }}
              >
                Yes, Render
              </button>
              <button
                className="px-5 py-2 rounded-full bg-gray-300 text-gray-800 font-medium shadow hover:bg-gray-400 transition"
                onClick={() => setShowRenderConfirm(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
        </PopupLayer>
      )}
    </div>
  );
}
