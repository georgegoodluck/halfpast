-- Lets a GiST index compare a uuid with "=", which no_double_booking needs.
CREATE EXTENSION IF NOT EXISTS btree_gist;
