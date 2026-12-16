export class SlackParser {
    static parseAssets(members) {
        if (!Array.isArray(members)) return [];

        return members.map((raw) => ({
            type: "employee",
            value: raw.profile?.email || raw.real_name || raw.id,
            links: [],
            metadata: {
                userId: raw.id,
                teamId: raw.team_id,
                name: raw.name,
                deleted: raw.deleted,
                color: raw.color,
                realName: raw.real_name,
                tz: raw.tz,
                tzLabel: raw.tz_label,
                tzOffset: raw.tz_offset,
                profile: {
                    title: raw.profile?.title,
                    phone: raw.profile?.phone,
                    skype: raw.profile?.skype,
                    realName: raw.profile?.real_name,
                    realNameNormalized: raw.profile?.real_name_normalized,
                    displayName: raw.profile?.display_name,
                    displayNameNormalized: raw.profile?.display_name_normalized,
                    fields: raw.profile?.fields,
                    statusText: raw.profile?.status_text,
                    statusEmoji: raw.profile?.status_emoji,
                    statusExpiration: raw.profile?.status_expiration,
                    avatarHash: raw.profile?.avatar_hash,
                    imageOriginal: raw.profile?.image_original,
                    isCustomImage: raw.profile?.is_custom_image,
                    email: raw.profile?.email,
                    huddleState: raw.profile?.huddle_state,
                    huddleStateExpiration: raw.profile?.huddle_state_expiration,
                    firstName: raw.profile?.first_name,
                    lastName: raw.profile?.last_name,
                    image24: raw.profile?.image_24,
                    image32: raw.profile?.image_32,
                    image48: raw.profile?.image_48,
                    image72: raw.profile?.image_72,
                    image192: raw.profile?.image_192,
                    image512: raw.profile?.image_512,
                    image1024: raw.profile?.image_1024,
                    statusTextCanonical: raw.profile?.status_text_canonical,
                    team: raw.profile?.team
                },
                isAdmin: raw.is_admin,
                isOwner: raw.is_owner,
                isPrimaryOwner: raw.is_primary_owner,
                isRestricted: raw.is_restricted,
                isUltraRestricted: raw.is_ultra_restricted,
                isBot: raw.is_bot,
                isAppUser: raw.is_app_user,
                updated: raw.updated,
                isEmailConfirmed: raw.is_email_confirmed,
                whoCanShareContactCard: raw.who_can_share_contact_card
            }
        }));
    }
}
