/**
 * Location: tests/homeSessionRestore.component.test.tsx
 * Exercise the public route across a real auth cache change. A pending
 * anonymous query must not strand the signed-in homepage on loading.
 */
import assert from "node:assert/strict";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, test, vi } from "vitest";

import { homepageClient } from "../src/features/marketing/api";
import { AuthProvider } from "../src/lib/auth";
import { queryClient } from "../src/lib/queryClient";
import { AppRoutes } from "../src/routes/AppRoutes";

const user = {
  id: "student-1",
  email: "student@example.com",
  fullName: "Student One",
  role: "student",
};

function homepage(title: string) {
  return Response.json({
    hero: {
      title,
      description: "Published copy",
      badge: "Test",
      cta_primary: "Courses",
      cta_secondary: "Login",
    },
    stats: [],
    howItWorks: { title: "How it works", description: "Test", features: [] },
  });
}

afterEach(() => {
  cleanup();
  queryClient.clear();
  homepageClient.clear();
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
});

for (const order of ["refresh first", "content first", "anonymous"]) {
  test("home renders across session restore with " + order, async () => {
    let restore!: (response: Response) => void;
    let publish!: (response: Response) => void;
    let requests = 0;
    let signedInCourseReads = 0;
    let publicCourseReads = 0;
    const session = new Promise<Response>((resolve) => {
      restore = resolve;
    });
    const initial = new Promise<Response>((resolve) => {
      publish = resolve;
    });
    vi.stubGlobal(
      "fetch",
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const path = new URL(String(input)).pathname;
        if (path.endsWith("/auth/refresh")) return session;
        if (path.endsWith("/me")) {
          return Response.json({
            profile: { ...user, status: "active", profileRevision: 0 },
          });
        }
        if (path.endsWith("/cms/homepage-content")) {
          assert.equal(new Headers(init?.headers).has("Authorization"), false);
          assert.equal(init?.credentials, "omit");
          requests += 1;
          return requests === 1 ? initial : Response.json({}, { status: 503 });
        }
        if (path.endsWith("/courses")) {
          if (
            new Headers(init?.headers).get("Authorization") ===
            "Bearer student-token"
          ) {
            signedInCourseReads += 1;
          } else {
            publicCourseReads += 1;
          }
          return Response.json({ courses: [] });
        }
        return Response.json([]);
      },
    );
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <MemoryRouter initialEntries={["/"]}>
            <AppRoutes />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => assert.equal(requests, 1));
    if (order !== "refresh first") {
      publish(homepage("Public Home"));
      await screen.findByRole("heading", { name: "Public Home" });
    }
    if (order === "anonymous") {
      await act(async () => restore(Response.json({}, { status: 401 })));
      await waitFor(() => assert.equal(publicCourseReads, 1));
      assert.ok(screen.getByRole("heading", { name: "Public Home" }));
      assert.equal(requests, 1);
      return;
    }

    queryClient.setQueryData(["private"], "previous scope");
    restore(Response.json({ accessToken: "student-token", user }));
    await screen.findByRole("button", { name: "Open account menu" });
    const cache = queryClient.getQueryCache().getAll();
    assert.ok(cache.every((entry) => entry.queryKey[0] !== "private"));
    if (order === "refresh first") {
      await act(async () => publish(homepage("Public Home")));
    }
    await screen.findByRole("heading", { name: "Public Home" });
    await waitFor(() => assert.equal(signedInCourseReads, 1));
    assert.equal(publicCourseReads, 0);
    assert.equal(requests, 1);
  });
}
