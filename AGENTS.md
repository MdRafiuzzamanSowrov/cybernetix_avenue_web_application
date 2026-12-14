# Project decisions

- Treat `/admin` as part of the Academy site context so its theme and navigation stay aligned with Academy.
- Store gallery photos in a dedicated private storage bucket with public read-only access for gallery objects; restrict all object mutations to admins because workspace policy blocks public buckets.