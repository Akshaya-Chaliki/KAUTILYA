import "@testing-library/jest-dom";

// jsdom has no layout/scrolling implementation.
Element.prototype.scrollIntoView = () => {};
