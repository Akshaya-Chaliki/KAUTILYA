import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HeroPage, shouldSkipHero } from "../components/auth/HeroPage";
import { Logo } from "../components/common/Logo";
import {
  SPLASH_SESSION_KEY,
  SplashScreen,
  shouldSkipSplash,
} from "../components/common/SplashScreen";

describe("Logo single-source-of-truth component", () => {
  it("renders mark, lockup, and animated variants with clean inline SVG", () => {
    const { rerender } = render(<Logo variant="mark" size="sm" />);
    const mark = screen.getByTestId("kautilya-logo");
    expect(mark).toHaveAttribute("data-variant", "mark");
    expect(mark.querySelector("svg")).toBeTruthy();

    rerender(<Logo variant="lockup" size="md" />);
    const lockup = screen.getByTestId("kautilya-logo");
    expect(lockup).toHaveAttribute("data-variant", "lockup");
    expect(lockup).toHaveTextContent("KAUTILYA");
    expect(lockup).toHaveTextContent("WAR ROOM");

    rerender(<Logo variant="animated" size="xl" />);
    const animated = screen.getByTestId("kautilya-logo");
    expect(animated).toHaveAttribute("data-variant", "animated");
    expect(animated.querySelector(".k-logo-stroke-shield")).toBeTruthy();
  });
});

describe("SplashScreen entrance animation and skip flags", () => {
  afterEach(() => {
    window.sessionStorage.clear();
    window.history.replaceState({}, "", "/");
    delete (window as unknown as { DEMO_MODE?: boolean }).DEMO_MODE;
  });

  it("skips on ?nosplash=1, DEMO_MODE, or sessionStorage flag", () => {
    expect(shouldSkipSplash()).toBe(false);

    window.history.replaceState({}, "", "/?nosplash=1");
    expect(shouldSkipSplash()).toBe(true);

    window.history.replaceState({}, "", "/");
    (window as unknown as { DEMO_MODE?: boolean }).DEMO_MODE = true;
    expect(shouldSkipSplash()).toBe(true);

    delete (window as unknown as { DEMO_MODE?: boolean }).DEMO_MODE;
    window.sessionStorage.setItem(SPLASH_SESSION_KEY, "1");
    expect(shouldSkipSplash()).toBe(true);
  });

  it("dismisses on click and persists session flag", async () => {
    const onComplete = vi.fn();
    render(<SplashScreen onComplete={onComplete} />);
    expect(screen.getByTestId("splash-screen")).toBeInTheDocument();
    expect(screen.getByTestId("kautilya-logo")).toHaveAttribute(
      "data-variant",
      "animated"
    );

    const user = userEvent.setup();
    await user.click(screen.getByTestId("splash-screen"));
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.getItem(SPLASH_SESSION_KEY)).toBe("1");
  });
});

describe("HeroPage landing showcase", () => {
  it("renders hero video and handles Enter War Room and Quick Demo actions", async () => {
    const onEnterLogin = vi.fn();
    const onQuickDemo = vi.fn();
    render(<HeroPage onEnterLogin={onEnterLogin} onQuickDemo={onQuickDemo} />);

    expect(screen.getByTestId("hero-page")).toBeInTheDocument();
    const video = screen.getByTestId("hero-video") as HTMLVideoElement;
    expect(video.getAttribute("src")).toBe("/hero-kautilya.mp4");

    const user = userEvent.setup();
    await user.click(screen.getByTestId("hero-enter-btn"));
    expect(onEnterLogin).toHaveBeenCalledTimes(1);

    await user.click(screen.getByTestId("hero-quick-demo-btn"));
    expect(onQuickDemo).toHaveBeenCalledWith(
      expect.objectContaining({
        role: "supervisor",
        badgeId: "SUP-IN-01",
      })
    );
    expect(shouldSkipHero()).toBe(false);
  });
});
