CREATE INDEX IF NOT EXISTS entity_auctionroom_status_idx ON entity_auctionroom(json_extract(data, '$.status'));
CREATE INDEX IF NOT EXISTS entity_auctionparticipant_room_user_idx ON entity_auctionparticipant(json_extract(data, '$.room_id'), json_extract(data, '$.user_id'));
CREATE INDEX IF NOT EXISTS entity_auctionparticipant_room_role_idx ON entity_auctionparticipant(json_extract(data, '$.room_id'), json_extract(data, '$.participant_role'));
CREATE INDEX IF NOT EXISTS entity_auctionevent_room_sequence_idx ON entity_auctionevent(json_extract(data, '$.room_id'), json_extract(data, '$.event_sequence'));
CREATE INDEX IF NOT EXISTS entity_auctionevent_room_created_idx ON entity_auctionevent(json_extract(data, '$.room_id'), created_date);
CREATE INDEX IF NOT EXISTS entity_auctionbid_room_timestamp_idx ON entity_auctionbid(json_extract(data, '$.room_id'), created_date);
CREATE INDEX IF NOT EXISTS entity_auctionbid_room_player_idx ON entity_auctionbid(json_extract(data, '$.room_id'), json_extract(data, '$.player_key'));
CREATE INDEX IF NOT EXISTS entity_auctionplayerpool_room_status_idx ON entity_auctionplayerpool(json_extract(data, '$.room_id'), json_extract(data, '$.status'));
CREATE INDEX IF NOT EXISTS entity_teamsquad_room_participant_idx ON entity_teamsquad(json_extract(data, '$.room_id'), json_extract(data, '$.participant_id'));
