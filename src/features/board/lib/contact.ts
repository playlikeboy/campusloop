/**
 * The phone number or handle a student left on a listing. Null when there is none:
 * the server stores "@username" for an empty field, and that person is reached by chat.
 */
export function sharedContact(contactInfo: string | null | undefined, username: string): string | null {
  const contact = contactInfo?.trim();
  return contact && contact !== `@${username}` ? contact : null;
}
