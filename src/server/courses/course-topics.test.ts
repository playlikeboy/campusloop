import { describe, expect, it } from "vitest";
import { courseTopic } from "./course-topics";

const topic = (title: string) => courseTopic(title)?.name ?? null;

describe("courseTopic", () => {
  it("finds the subject named in the title", () => {
    expect(topic("1.2 OPERATING SYSTEM (Complete Playlist)")).toBe("Operating Systems");
    expect(topic("Data Structures And Algorithms In Python")).toBe("Data Structures");
    expect(topic("1.9 ALGORITHM (Complete Playlist)")).toBe("Design and Analysis of Algorithms");
    expect(topic("Statistics for Data Science - Hindi Course")).toBe("Probability and Statistics");
    expect(topic("C Programming Tutorial for Beginners")).toBe("C Programming");
  });

  it("does not mix up subjects that share a word", () => {
    expect(topic("Convolutional Neural Networks")).toBe("Deep Learning");
    expect(topic("JavaScript Full Course")).toBeNull();
    expect(topic("C++ Full Course")).toBe("C++");
    expect(topic("Embedded and Real Time Operating Systems (ERTOS)")).toBeNull();
    expect(topic("Quantum Algorithms and Cryptography")).toBe("Cryptography and Network Security");
  });

  it("has no topic when the title names no college subject", () => {
    for (const title of ["LangChain", "Startup School 2026", "CS50x: Introduction to Computer Science (2025)", "Flutter"]) {
      expect(topic(title)).toBeNull();
    }
  });
});
