import { routeForNotificationType } from "@/lib/notificationRoutes";

describe("routeForNotificationType", () => {
  it("opens the Baby Future Fund from a gift notification", () => {
    expect(routeForNotificationType("gift_received")).toBe("/dashboard/financial");
  });
  it("has no route for a type it doesn't know", () => {
    expect(routeForNotificationType("something_else")).toBeNull();
  });
});
