# Fiddlesticks

A collection of small browser puzzles and card games. Terms are grouped by game.

## Pipes

**Tile**:
One square of the board. It has a fixed set of arms and can be rotated in place.
_Avoid_: Cell, piece

**Kind**:
The shape of a tile's arms: end (one arm), straight (two opposite), corner (two adjacent), or tee (three).
_Avoid_: Type, piece type

**Arm**:
One open side of a tile, where its pipe reaches the tile's edge.
_Avoid_: Pipe end, opening, connector

**Join**:
Two arms of neighbouring tiles that face each other.
_Avoid_: Link, connection

**Loose end**:
An arm with no join: it faces a side with no arm, or the board's edge.
_Avoid_: Leak, open end

**Source**:
The marked centre tile that lighting spreads out from.
_Avoid_: Root, server, power

**Lit**:
A tile that is connected to the source by an unbroken chain of joins.
_Avoid_: Powered, connected, filled

**Network**:
The tiles and joins that make up the puzzle. When it's solved, it's a single tree that covers every tile.
_Avoid_: Graph, circuit

**Lock**:
A mark the player puts on a tile to stop it rotating. It doesn't affect whether the puzzle is solved.
_Avoid_: Pin, freeze

**Solved**:
A board with no loose ends and every tile lit.
_Avoid_: Complete, won

## Nonogram

**Cell**:
One square of the board. It is blank until the player marks it.
_Avoid_: Square, tile

**Line**:
One row or one column of the board.
_Avoid_: Lane, strip

**Clue**:
The numbers beside a line: the lengths of its runs, in order.
_Avoid_: Hint (that is the Hint button's answer), key

**Run**:
A block of consecutive filled cells in a line's solution. Each clue number is one run.
_Avoid_: Using "run" for anything else, such as a drag across cells; Block, group

**Mark**:
What the player puts on a blank cell: fill or X. A cell can be marked once, and marks can't be undone.
_Avoid_: Paint, set

**Fill**:
A mark that says the cell is part of the picture.
_Avoid_: Shade, black

**X**:
A mark that says the cell is empty in the picture.
_Avoid_: Cross, dot, blank (a blank cell is unmarked)

**Mode**:
Which mark a left click or left drag makes: Fill or X. A right click or right drag always marks X.
_Avoid_: Tool, brush

**Drag**:
A press that moves off its start cell. It marks every cell along one line, from the start to the pointer.
_Avoid_: Run, swipe, stroke

**Mistake**:
A mark that disagrees with the solution. It is counted, and the cell shows its true value in red.
_Avoid_: Error, wrong move

**Hint**:
One blank cell that a single line's clue decides, and the line that proves it.
_Avoid_: Clue, tip

## Bridges

**Island**:
A circle on the board with a count in it. Every other cell is water.
_Avoid_: Node, dot, circle

**Count**:
The number on an island: how many bridges touch it in the solution, from 1 to 8.
_Avoid_: Number, clue (that is Nonogram's), value

**Neighbour**:
An island in the same row or column as another, with only water between them. Bridges only join
neighbours.
_Avoid_: Adjacent (neighbours can be far apart), link

**Pair**:
Two neighbours, and the place a bridge between them would go.
_Avoid_: Edge, connection

**Bridge**:
A straight line joining a pair. A pair has 0, 1 or 2 bridges, drawn as no line, one line or a double line.
Bridges never cross each other or pass over an island.
_Avoid_: Link, edge, line (on its own)

**Level**:
How many bridges a pair has: 0, 1 or 2.
_Avoid_: Weight, width

**Done island**:
An island touched by exactly its count of bridges. It is drawn in the calm done colour.
_Avoid_: Full, complete, satisfied

**Over island**:
An island touched by more bridges than its count. It is flagged in the warning colour.
_Avoid_: Overfull, broken

**Solved**:
A board where every island is done and bridges connect every island into one group.
_Avoid_: Complete, won

**Hint**:
Either one pair with more bridges than the solution, pointed out and left as it is, or one pair the solver can
settle from the bridges already laid, set to its level.
_Avoid_: Tip, clue

## Decant

**Shelf**:
The tube and every bottle, as the board shows them.
_Avoid_: Board (in UI text), rack

**Bottle**:
Holds a few layers of sand. Every bottle is the same size.
_Avoid_: Tube (that is the tall one), glass, vial

**Tube**:
The tall bottle at the left of the shelf. It holds three bottles of sand and one layer more, and is dealt with
one layer of its color, so only that color can ever go in. Sand never comes back out of it.
_Avoid_: Bottle (when the tube is meant), reservoir, column

**Layer**:
One unit of one color of sand: a bottle's capacity is counted in layers.
_Avoid_: Block, unit

**Band**:
Layers of one color lying together in a bottle. A pour takes the band at the top.
_Avoid_: Run (that is Nonogram's), stack

**Spare bottle**:
A bottle dealt empty, the room the player has to work in.
_Avoid_: Empty, free bottle

**Pour**:
Moving the band at the top of one bottle onto another whose top is the same color, or into an empty one: as
much of it as fits. One step undo can take back.
_Avoid_: Move (in UI text), tip

**Hint**:
A pour from a way to finish the shelf that the solver finds from the shelf as it stands: the bottle to pour
from is lit, the one to pour into ringed.
_Avoid_: Tip, clue

**Solved**:
The tube full, and every bottle empty or full of one color.
_Avoid_: Complete, won (in UI text)

## Depot

**Lot**:
The grid the vehicles are parked on at the start.
_Avoid_: Board (in UI text), grid, car park

**Vehicle**:
A car or a bus, of one color, facing one of four directions along the lot.
_Avoid_: Bus (when a car could be meant), piece

**Car**:
A vehicle two cells long with 4 seats.

**Bus**:
A vehicle three cells long with 8 seats.

**Seat**:
Room for one passenger in a vehicle.
_Avoid_: Capacity, slot

**Blocked**:
A vehicle with another vehicle between its front and the lot's edge. Tapping it does nothing but shake it.
_Avoid_: Stuck (that is the whole depot)

**Bay**:
A place a vehicle waits for passengers once it has driven off the lot. There are a few, side by side.
_Avoid_: Slot (that is Cards'), spot, parking space

**Queue**:
The line of passengers waiting to board, in order. All of it is shown.
_Avoid_: Crowd, line

**Passenger**:
One person in the queue, of one color. Every color has exactly as many passengers as its vehicles have seats.
_Avoid_: Person, rider

**Board**:
The passenger at the front of the queue getting into a waiting vehicle of their color, leftmost bay first. A
full vehicle drives away and frees its bay.
_Avoid_: Load, enter

**Stuck**:
Every bay taken and no waiting vehicle of the front passenger's color. The game is lost.
_Avoid_: Blocked (that is one vehicle), game over

**Solved**:
Every passenger boarded and every vehicle gone.
_Avoid_: Complete, won (in UI text)

## Skein

**Ring**:
The loop of stitches at the top. It turns clockwise, one stitch at a time, carrying each stitch to the
needle.
_Avoid_: Hoop, track, loop

**Stitch**:
One unit of one color of yarn on the ring. Every color has exactly as many stitches as its spools hold.
_Avoid_: Layer (that is Decant's), block

**Needle**:
The point at the middle of the ring's bottom side where stitches come off.
_Avoid_: Head, front

**Lane**:
One of the columns of spools under the ring. Only its top spool can be hooked.
_Avoid_: Column, conveyor, cascade (that is FreeCell's)

**Spool**:
Holds six stitches of one color.
_Avoid_: Reel, bobbin

**Spindle**:
A place a hooked spool waits and winds. There are a few, side by side under the needle.
_Avoid_: Slot (that is Cards'), bay (that is Depot's)

**Hook**:
Tapping a lane: its top spool goes onto the leftmost free spindle. One step, counted.
_Avoid_: Pick, grab

**Wind**:
The stitch at the needle going onto the leftmost hooked spool of its color, and the ring turning on by one.
Stitches wind until the one at the needle has no spool to go to. A full spool leaves, and the spools right
of it move left.
_Avoid_: Pull, unravel

**Stuck**:
No hooked spool for the stitch at the needle, and no spool can be hooked: every spindle taken, or every lane
empty. The game is lost.
_Avoid_: Game over, blocked

**Solved**:
Every stitch wound off the ring and every spool gone.
_Avoid_: Complete, won (in UI text)

## Cards

Terms shared by the card games (Solitaire, FreeCell). Each game's own piles get their own section.

**Suit**:
Hearts, diamonds, clubs or spades. Hearts and diamonds are red, clubs and spades black.
_Avoid_: Colour (that is red or black), kind

**Rank**:
A card's value from Ace (1) to King (13), shown as A, 2–10, J, Q, K.
_Avoid_: Value, number

**Pip**:
The suit's symbol (♥ ♦ ♣ ♠) drawn on a card.
_Avoid_: Icon, glyph

**Index**:
A card's rank and pip printed together in a corner ("10♥"): large at the top left, smaller at the bottom
right. The top one stays showing when another card fanned over it covers the rest.
_Avoid_: Label, corner

**Face**:
The side of a face-up card, showing its index.
_Avoid_: Front

**Back**:
The striped side of a face-down card.
_Avoid_: Reverse, cover

**Slot**:
A place a card can go, drawn as a dashed outline when no card is on it.
_Avoid_: Placeholder, space

## FreeCell

**Card**:
One of the 52. In FreeCell every card is always face up.

**Cascade**:
One of the eight places the cards are dealt into at the start, each card overlapping the one before. Only
the card at its foot can be played onto.
_Avoid_: Column, tableau, pile

**Free cell**:
A place that holds a single card, any card. There are four.
_Avoid_: Reserve, cell (that is Nonogram's), slot

**Foundation**:
A place where one suit is built up from Ace to King. There are four.
_Avoid_: Home, goal

**Place**:
Any cascade, free cell or foundation, where a card can be taken from or put down.
_Avoid_: Pile, spot, location

**Arrangement**:
Where every card is at one moment: the cascades, free cells and foundations, without the moves that led
there. Undo goes back to the arrangement before the last move.
_Avoid_: Layout (that is the board's geometry), position

**Sequence**:
Cards at the foot of a cascade that run down in rank and alternate colour.
_Avoid_: Run (that is Nonogram's), stack

**Move**:
Taking one card, or a sequence, from one place and putting it on another, as one step undo can take back.
_Avoid_: Play, turn

**Capacity**:
The most cards one move can carry: (empty free cells + 1) × 2^(empty cascades), counting one fewer empty
cascade when the move goes into one.
_Avoid_: Supermove, limit

**Tap**:
A press on a card that doesn't drag it. The game picks where the card goes: a foundation, then a cascade
that isn't empty, then an empty cascade, then a free cell.
_Avoid_: Click (on a phone it's a finger), double-click

**Drag**:
A press on a card that lifts it, with the cards below it in a cascade, follows the pointer and drops them on
the place where it is released. A drop the rules refuse puts them back where they came from.
_Avoid_: Run, swipe

**Auto-play**:
Moving safe cards up to the foundations without the player asking.
_Avoid_: Auto-move, autocomplete

**Safe card**:
A card that no card left in play could still need to go onto it: it can go onto its foundation, and both
cards of the other colour one rank lower are already on foundations. Aces and Twos are always safe.

**Solved**:
All 52 cards on the foundations.
_Avoid_: Complete, won

**Hint**:
One move toward a win: the cards it takes are outlined, and where they go has a dashed outline. After every
move the game searches for a way to win from the new arrangement; Hint is enabled while there is one, and
disabled when the search finds none.
_Avoid_: Tip, clue, suggestion

**Layout**:
The board's geometry at one width: where every place and every card is drawn, and so what a point hits.
_Avoid_: Arrangement (that is where the cards are), geometry

**Fan step**:
How far each card in a cascade sits below the one before it. A long cascade closes up its fan step to stay
within the board's maximum height, but never below a card's index.
_Avoid_: Offset, shift, spacing
