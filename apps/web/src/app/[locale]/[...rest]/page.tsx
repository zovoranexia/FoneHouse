import { notFound } from 'next/navigation';

// Any URL no other page claims lands here so the localized, fully-themed 404 renders (not the bare framework one).
export default function CatchAll() {
  notFound();
}
