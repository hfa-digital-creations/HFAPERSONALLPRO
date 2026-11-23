-- The voice assistant's default wake name is now "Hey HFA". Users still on
-- the old untouched default move over; anyone who set their own keeps it.
ALTER TABLE users ALTER COLUMN wake_word SET DEFAULT 'Hey HFA';
UPDATE users SET wake_word = 'Hey HFA' WHERE wake_word = 'Hi Dude';
