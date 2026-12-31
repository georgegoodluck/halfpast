import { calendarFile } from "@/lib/calendar-file";
import { appUrl, managePath } from "@/lib/manage-link";
import { findManaged } from "@/lib/public";

export async function GET(_: Request, { params }: RouteContext<"/manage/[token]/calendar.ics">) {
  const { booking, business, staffName } = await findManaged((await params).token);
  const file = calendarFile({
    id: booking.id,
    start: booking.startsAt,
    end: booking.endsAt,
    title: `${booking.serviceName} at ${business.name}`,
    location: business.address,
    description: `With ${staffName}. Change or cancel: ${appUrl(managePath(booking.id))}`,
  });
  return new Response(file, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="appointment.ics"',
      "Cache-Control": "private, no-store",
    },
  });
}
