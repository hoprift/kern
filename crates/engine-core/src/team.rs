//! Authoritative match reducer. Contacts are sampled by the host, never by a peer.
//! Inputs are player masks for home A/B, hill, tags, inactive, co-op and goal sensors.
pub fn team_tick(state: &mut [u32], contacts: &[u32]) -> bool {
    let [
        mode,
        limit,
        target,
        a,
        b,
        tick,
        left,
        right,
        outcome,
        red,
        blue,
        found,
        previous,
        shared,
    ] = state
    else {
        return false;
    };
    let &[home_a, home_b, hill, tagged, inactive, interact, goal] = contacts else {
        return false;
    };
    let players = *a | *b;
    if *mode > 4
        || *limit == 0
        || *target == 0
        || *a == 0
        || *a & *b != 0
        || (*mode != 4 && *b == 0)
        || players > 65535
        || *tick >= *limit
        || *outcome != 0
        || (*mode != 2 && (*left >= *target || *right >= *target))
        || *red & !*b != 0
        || *blue & !*a != 0
        || red.count_ones() > 1
        || blue.count_ones() > 1
        || *found & !*b != 0
        || *shared & !players != 0
        || *previous > 3
        || goal > 3
        || (home_a | home_b | hill | tagged | inactive | interact) & !players != 0
    {
        return false;
    }
    *tick += 1;
    let live = players & !inactive;
    match *mode {
        0 => {
            // A tag returns the flag. Capture requires your own flag to be home.
            let eligible = live & !tagged;
            *red &= eligible;
            *blue &= eligible;
            if *red == 0 {
                *red = first(home_a & *b & eligible)
            }
            if *blue == 0 {
                *blue = first(home_b & *a & eligible)
            }
            if *red == 0 && *blue & home_a != 0 {
                *left += 1;
                *blue = 0
            } else if *blue == 0 && *red & home_b != 0 {
                *right += 1;
                *red = 0
            }
        }
        1 => {
            let inside = hill & live;
            if inside != 0 && inside & *b == 0 {
                *left += 1
            }
            if inside != 0 && inside & *a == 0 {
                *right += 1
            }
        }
        2 => {
            if live & *a != 0 {
                *found |= tagged & *b & live
            }
            *left = found.count_ones();
            if *found == *b {
                *outcome = 1
            }
        }
        3 => {
            let edge = goal & !*previous;
            *left += u32::from(edge & 1 != 0);
            *right += u32::from(edge & 2 != 0);
            *previous = goal;
        }
        _ => {
            *shared |= interact & live;
            if *shared == players {
                *left += 1;
                *shared = 0
            }
        }
    }
    if *mode != 2 && (*left >= *target || *right >= *target || *tick == *limit) {
        *outcome = if *mode == 4 {
            if *left >= *target { 1 } else { 2 }
        } else if *left > *right {
            1
        } else if *left < *right {
            2
        } else {
            3
        };
    } else if *mode == 2 && *tick == *limit && *outcome == 0 {
        *outcome = 2
    }
    true
}
fn first(mask: u32) -> u32 {
    mask.isolate_lowest_one()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn flag_carrier_and_invalid_packets() {
        let mut s = [0, 60, 1, 1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        let before = s;
        assert!(!team_tick(&mut s, &[4, 0, 0, 0, 0, 0, 0]));
        assert_eq!(s, before);
        assert!(team_tick(&mut s, &[0, 1, 0, 0, 0, 0, 0]));
        assert_eq!(s[10], 1);
        assert!(team_tick(&mut s, &[1, 0, 0, 0, 0, 0, 0]));
        assert_eq!(s[8], 1);
    }
}
