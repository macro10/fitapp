# FitApp

Personal workout logging: a user records the exercises and sets they perform in a session, then reviews progress over time.

## Language

**Consistency**:
The average number of training days per week over the chosen range (3M or 6M on Progress).
_Avoid_: Frequency (that counts workouts, not days), streak

**Workout**:
One training session by a user on a date, made of performed exercises.
_Avoid_: Session, log

A workout of only cardio is still a workout.

**Workout Day**:
The calendar date, where the user was, on which a workout was done. Fixed when the workout is saved; it never shifts when the user changes time zone.
_Avoid_: Workout date (ambiguous with the moment it was logged)

**Exercise Kind**:
Whether an exercise is Strength or Cardio; it decides what a performed exercise of it records. Fixed per exercise.
_Avoid_: Type, mode

**Performed Exercise**:
One exercise as done within a workout: a list of sets for a strength exercise, or one cardio entry for a cardio exercise.
_Avoid_: Workout exercise

**Set**:
One continuous effort of an exercise: a rep count at a weight. For a bodyweight exercise the weight is the added weight (0 or more).

**Bodyweight Exercise**:
A strength exercise whose load is its Body Weight Share of the user's body weight plus any added weight. Still Exercise Kind Strength; assisted (negative) weight is not modelled. Catalog exercises are flagged from a reviewed list; a custom exercise is flagged (with its share) at creation and fixed afterwards.
_Avoid_: Calisthenics, body-only exercise, a third Exercise Kind

**Body Weight Share**:
The percentage of body weight a Bodyweight Exercise moves, in 10% steps from 10 to 100 (e.g. 100% pull-ups, 70% push-ups, 50% sit-ups, 30% leg raises). Fixed per exercise; no per-user override.
_Avoid_: Tier, bodyweight factor, multiplier

**Body Weight Used**:
The body weight a bodyweight performed exercise counts as load: the user's Body Weight Entry on or before the workout's date, however old, fixed when the workout is saved. Later edits to entries never change it. Absent when the user had no entry (or skipped the weigh-in) and on workouts saved before it existed; never backfilled. The performed exercise then counts its logged weight only, as any strength exercise.

**Cardio Entry**:
The record of a cardio performed exercise: a duration and an optional distance (in miles or km). One per performed exercise; no intervals.
_Avoid_: Cardio set, interval, lap

**Pace**:
Duration divided by distance for a cardio entry; always derived, never recorded.

**Estimated 1RM**:
The heaviest single rep a set implies, computed from its weight and reps (Epley); always derived, never recorded. A set at weight 0 has none. For a bodyweight exercise the weight is Body Weight Share × Body Weight Used plus added weight; without a Body Weight Used it is the logged weight alone, as for any strength set.
_Avoid_: e1RM, max, calculated max

**Current Est. 1RM**:
The best Estimated 1RM of an exercise among the workouts of the 90 days up to today (the user's local date). With none in that time it is the latest workout's that has one. The exercise page's headline and the base of its percentages.
_Avoid_: recent max, current max

**All-time Est. 1RM**:
The best Estimated 1RM of an exercise over all of the user's workouts; shown as a second line when it differs from the Current Est. 1RM.
_Avoid_: lifetime max, PR (alone)

**Rep Range**:
6 to 12 reps: the reps a Next Time Target moves through before it raises the weight.
_Avoid_: rep window, hypertrophy range

**Next Time Target**:
The suggested set for the next session of an exercise, worked out from the last session's sets.
_Avoid_: goal (that is a Strength Goal), prescription

**Personal Record (PR)**:
A best for one exercise that beats every earlier workout's best. Strength kinds: heaviest weight (top set) and best estimated 1RM. Bodyweight exercises: most reps in one set, heaviest added weight (only when some was added, and only on performed exercises with a Body Weight Used), and best estimated 1RM. Cardio kinds: longest distance and fastest pace. Always derived from logged workouts, so deleting a workout changes PR history.
_Avoid_: Record, best (alone), achievement

**PR Mark**:
The small gold trophy shown on the exact set that made a Personal Record (own workout, finish summary, a friend's workout). Gold appears only on PR Marks and PR labels.
_Avoid_: Badge, star, medal

**Live PR**:
A PR Mark the logger shows on a set the moment it is logged, when it beats every earlier workout by the same rules as Personal Records. Several sets in one workout can each get one; none when history isn't loaded.
_Avoid_: Instant PR, new record popup

**Other-unit Hint**:
The same weight in the unit that isn't the Weight Unit preference, to 0.1: always under the weight dial ("≈ 220.5 lb"), and on a saved set only when it was logged in the other unit ("100 kg (220.5 lb)").
_Avoid_: Conversion, alt weight

**Heaviest Lift**:
The set with the most weight a user has ever logged on a strength exercise, shown with its reps (more reps win at equal weight). Always a real set, never an Estimated 1RM; an exercise's first workout already has one, unlike a Personal Record.
_Avoid_: Best lift, max, 1RM

**Milestone**:
A round mark a user's Heaviest Lift on a barbell exercise has reached: a plate weight (135, 225, 315 lb...; 60, 100, 140 kg...) or a multiple of their body weight (1x, 1.5x, 2x...). Always derived; only the highest is shown, body weight before plates.
_Avoid_: Badge, achievement, level

**Gender**:
Female or male, chosen by the user. It only picks which body figure they see; private to the user.
_Avoid_: Sex, body type

**Body Weight Entry**:
The user's body weight on a date; at most one per day (a later entry that day replaces it). It is load only for bodyweight exercises (as Body Weight Used); it never changes any other exercise's weight, volume, or estimated 1RM.
_Avoid_: Weigh-in, bodyweight log

**Weight Unit**:
The user's single preference of lb or kg, used to show every weight in the app.
_Avoid_: Units setting (ambiguous with distance)

**Volume**:
Sum of reps × weight over a workout's sets. Cardio contributes nothing. A bodyweight exercise's sets count Body Weight Share × Body Weight Used plus added weight; without a Body Weight Used they count the logged weight only. Anyone but the owner sees a volume that counts logged weights only, so it says nothing about the owner's body weight.
_Avoid_: Load, tonnage

**Superset**:
Two or more strength performed exercises in one workout done in rotation (one set of each in turn) instead of finishing all sets of one before the next. Members may end with different set counts.
_Avoid_: Circuit, tri-set, giant set, pairing

**Round**:
One pass through every active member of a superset, one set each.
_Avoid_: Cycle, lap

**Template**:
A saved, reusable list of exercises for starting a new workout, with a target set count per strength exercise (cardio exercises carry no target) and their superset grouping.
_Avoid_: Routine, program, plan

**Reaction**:
What a user gives a friend's workout: Kudos (a thumbs up), Strong or Fire. One per person per workout; another kind replaces it. Never on one's own workout; counted and shown only while the two are friends.
_Avoid_: Like, emoji, Kudos (that is the first kind, not the word for all three)

**Comment**:
A short plain text on a workout, up to 200 characters, by its owner or a friend of theirs. Whoever can see the workout can read it, but only while its writer is the owner or still their friend. Its writer can delete it, and so can the workout's owner.
_Avoid_: Reply, message, note

**Crew**:
A named group of 2 to 8 users who chose to join it. Members see each other's username and trained days, also without a Friendship, and nothing else. At most one per user.
_Avoid_: Team, squad, group, friends

**Crew Week**:
A Crew's trained days from Monday to Sunday, counted together against one shared target that is fixed on Monday from its last four weeks.
_Avoid_: Challenge, competition, crew goal

**Crew Challenge**:
What the members of a Crew who join it set out to do in one week: a number of trained days each, or a number of sets of one muscle group together. One per Crew and week; it never says who is in it or who hasn't done their part.
_Avoid_: Crew Week (that is everyone, every week), competition, crew goal

**Crew Streak**:
The run of weeks in which a Crew met its target. One missed week in any four is forgiven, as for a Streak.
_Avoid_: Streak (that is one user's)

**Habit Goal**:
The number of Workout Days a user aims for each week, Monday to Sunday. Any workout counts, cardio included; two workouts on one day count once. At most one per user; private to them. A changed goal applies from the next Monday (at once in the week the very first goal starts); earlier weeks keep the goal they had.
_Avoid_: Frequency goal, weekly target

**Strength Goal**:
A weight and rep count a user aims to lift on one strength exercise (e.g. 225 lb × 5; for a bodyweight exercise the weight is the added weight), at most 12 reps, with an optional deadline. Reached only by a logged set, never by an estimated 1RM. At most three active at once; private to the user.
_Avoid_: PR goal, target max

**Streak**:
The run of weeks in which a user met their Habit Goal. One missed week in any four is forgiven: it does not end the streak, and does not add to it. Weeks before the first Habit Goal never count, and the week a goal starts after a time without one is never a miss.
_Avoid_: Daily streak, chain

**Break**:
A stretch of up to four weeks a user marks in advance as time off. Its weeks neither add to a Streak nor end it.
_Avoid_: Pause, freeze, rest week

**Week Status**:
Where the current week stands against the Habit Goal: Done, On Track, Last Chance (a day was skipped and every remaining one is needed) or Missed (no longer reachable). A week inside a Break shows Break instead.
_Avoid_: Pace (that is cardio)

**Lift Trend**:
The direction of a strength exercise's best estimated 1RM, comparing the last four weeks with the eight weeks before them: Rising (the recent best visibly beats the earlier one), Stalled (no improvement in four weeks despite at least three workouts of it), Falling (recent best at least 5% under the earlier best, over at least two workouts, so one light day never counts) or Unknown (trained too little to tell).
_Avoid_: Plateau, progress

**Weekly Sets**:
The sets a muscle group got in a week: one for each set of an exercise that mainly trains it, half for each set that trains it secondarily. Judged against the user's own last eight weeks, not a fixed guide.
_Avoid_: Muscle volume (Volume is reps × weight)

**Neglected**:
Said of a muscle group with under half its usual Weekly Sets, or untrained for ten days.
_Avoid_: Weak, undertrained, imbalanced

**Next Step**:
The single, dismissible suggestion shown to a user, picked by fixed rules in this order: Habit Goal at risk, a Strength Goal's exercise stalled or untrained, a Neglected muscle group.
_Avoid_: Recommendation, tip, AI coach
