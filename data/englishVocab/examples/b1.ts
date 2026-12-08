/**
 * B1 examples.
 *
 * One patch per entry that needs a sentence written for it: `add` for the
 * second example (or both, when the bundled pack has none) and `replace` for a
 * bundled example that never mentions the headword or duplicates another. Keyed
 * by the entry's stable id, so nothing here can renumber a card.
 */
import type { ExamplePatch } from './patch';

export const B1_EXAMPLES: Record<string, ExamplePatch> = {
  "en-b1-0001": { add: ["A kangaroo can carry a baby in its pouch for months."] },
  "en-b1-0002": { add: ["Swimmers were warned that a dolphin had come close to the beach."] },
  "en-b1-0003": { add: ["The chip shop was out of cod, so we had haddock instead."] },
  "en-b1-0004": {
    replace: "He opened a can of tuna and made himself a quick sandwich.",
    add: ["The supermarket sells fresh tuna at the fish counter on Fridays."],
  },
  "en-b1-0005": { add: ["Every night the frogs in the garden keep us awake."] },
  "en-b1-0006": { add: ["The tiger paced along the back of its enclosure at the zoo."] },
  "en-b1-0007": {
    replace: "She is terrified of spiders and checks the room twice before bed.",
    add: ["A spider had built its web across the bathroom window."]
  },
  "en-b1-0008": { add: ["We took the cat to the vet because she had stopped eating."] },
  "en-b1-0009": { add: ["We had turkey with roast potatoes for dinner on Sunday."] },
  "en-b1-0010": { add: ["Our neighbour's kitten climbed the curtain and could not get down."] },
  "en-b1-0011": { add: ["A bat flew into the room through the open window."] },
  "en-b1-0012": { add: ["A donkey stood by the gate, waiting to be fed."] },
  "en-b1-0013": { add: ["The dog's fur was still wet from the river."] },
  "en-b1-0014": { add: ["The farmer kept a bull in the field behind the barn."] },
  "en-b1-0015": {
    replace: "A goat was standing on the roof of the old shed.",
    add: ["The goats climbed the rocky slope without any trouble."]
  },
  "en-b1-0016": {
    replace: "The island is famous for its wildlife and its quiet beaches.",
    add: ["Building the road would destroy the wildlife in the valley."]
  },
  "en-b1-0017": { add: ["Owls hunt small animals in the dark."] },
  "en-b1-0018": { add: ["The male birds are brighter than the females."] },
  "en-b1-0019": { add: ["Two of the female elephants were expecting babies."] },
  "en-b1-0020": { add: ["The creature lived deep in the ocean and had never been photographed."] },
  "en-b1-0021": {
    replace: "We had to close the windows because the mosquitoes were so bad.",
    add: ["A mosquito bite on his ankle took a week to stop itching."],
  },
  "en-b1-0022": {
    replace: "The parrot had lived in a small cage for years.",
    add: ["She cleans the rabbit's cage every Saturday morning."],
  },
  "en-b1-0023": { add: ["A butterfly landed on the flowers by the kitchen door."] },
  "en-b1-0024": { add: ["Whale watching boats leave the harbour every morning in summer."] },
  "en-b1-0025": {
    add: [
      "A shark was seen near the beach, so nobody went swimming.",
      "The aquarium has a tunnel you walk through while sharks swim above you.",
    ],
  },
  "en-b1-0026": { add: ["The penguins at the zoo line up for their fish every afternoon."] },
  "en-b1-0027": { add: ["A giraffe can reach leaves that no other animal can touch."] },
  "en-b1-0028": { add: ["My aunt's parrot says good morning to everyone who walks in."] },
  "en-b1-0029": {
    replace: "A camel can walk for days without drinking any water.",
    add: ["We rode a camel across the sand to the old village."]
  },
  "en-b1-0030": {
    replace: "He keeps cattle on the land behind his father's farm.",
    add: ["The cattle were moved to a higher field before the rain came."]
  },
  "en-b1-0031": { add: ["He gave her a single rose on their anniversary."] },
  "en-b1-0032": {
    replace: "The garden was full of bees working on the lavender.",
    add: ["A bee flew in through the window and landed on the jam."]
  },
  "en-b1-0033": { add: ["Ants had found the sugar and were carrying it away."] },
  "en-b1-0034": { add: ["The app crashed again because of a bug in the latest update."] },
  "en-b1-0035": { add: ["She found the answer on a forum while searching the web."] },
  "en-b1-0036": { add: ["His lip was cut after he fell off his bike."] },
  "en-b1-0037": {
    add: [
      "The doctor found a small lump in her left breast.",
      "Chicken breast is the cheapest cut in this shop.",
    ],
  },
  "en-b1-0038": {
    add: [
      "Her skin turned red after a day in the sun.",
      "Wash your hands with soap and warm water to keep your skin clean.",
    ],
  },
  "en-b1-0039": {
    add: [
      "He broke a bone in his wrist playing football.",
      "The dog buried a bone at the bottom of the garden.",
    ],
  },
  "en-b1-0040": { add: ["Her curly hair was impossible to control in the rain."] },
  "en-b1-0041": { add: ["My uncle has been bald since he was thirty."] },
  "en-b1-0042": { add: ["Many men start to go bald in their forties."] },
  "en-b1-0043": {
    replace: "He cut himself while trying to shave in a hurry.",
    add: ["He shaves every morning before he leaves for work."]
  },
  "en-b1-0044": { add: ["He grew a mustache during the holidays and kept it."] },
  "en-b1-0045": { add: ["She twisted her ankle on the stairs and had to rest it."] },
  "en-b1-0046": { add: ["These boots are too tight around the heel."] },
  "en-b1-0047": { add: ["Regular exercise is good for your heart."] },
  "en-b1-0048": { add: ["The soup was so hot that it burned my tongue."] },
  "en-b1-0049": { add: ["He put his hand on her forehead to check her temperature."] },
  "en-b1-0050": { add: ["My knee still hurts when I climb the stairs."] },
  "en-b1-0051": { add: ["She carried the bag on her shoulder all the way home."] },
  "en-b1-0052": { add: ["He hit his elbow on the door and dropped the plates."] },
  "en-b1-0053": { add: ["I cut my thumb while chopping onions."] },
  "en-b1-0054": { add: ["He rested his chin on his hand and listened."] },
  "en-b1-0055": { add: ["The wind had made her cheeks bright red."] },
  "en-b1-0056": { add: ["My throat hurts when I swallow."] },
  "en-b1-0057": { add: ["That was the least useful meeting I have attended all year."] },
  "en-b1-0058": { add: ["Some of the students finished early and helped the others."] },
  "en-b1-0059": { add: ["There is plenty of time, so take the slow route."] },
  "en-b1-0060": { add: ["None of the shops were open when we arrived."] },
  "en-b1-0061": {
    add: [
      "A mechanic fixed the brakes in less than an hour.",
      "We need to fix a date for the meeting before Friday.",
    ],
  },
  "en-b1-0062": {
    replace: "He came back from the barber with a very short haircut.",
    add: ["I need a haircut before the wedding on Saturday."]
  },
  "en-b1-0063": {
    replace: "The exchange rate made our hotel much more expensive than planned.",
    add: ["The exchange rate was better at the bank than at the airport."]
  },
  "en-b1-0064": { add: ["The cash machine outside the station was out of money."] },
  "en-b1-0065": { add: ["She bought two bottles of perfume at the duty-free shop."] },
  "en-b1-0066": { add: ["It is not the number of hours you work that counts."] },
  "en-b1-0067": {
    replace: "The government raised the tax on cigarettes again this year.",
    add: ["The government has raised the tax on petrol again."]
  },
  "en-b1-0068": { add: ["He does not have a penny left until payday."] },
  "en-b1-0069": { add: ["The total cost of the trip came to less than we expected."] },
  "en-b1-0070": {
    replace: "She keeps old coins in a box under her bed.",
    add: ["He put a coin in the machine and pressed the green button."],
  },
  "en-b1-0071": { add: ["Admission to the museum is free on the first Sunday of the month."] },
  "en-b1-0072": { add: ["The school charges a small fee for the bus service."] },
  "en-b1-0073": { add: ["A large amount of the money was never recovered."] },
  "en-b1-0074": { add: ["I pay my rent by transfer from my bank account."] },
  "en-b1-0075": { add: ["She spent a huge sum on the wedding and regretted it."] },
  "en-b1-0076": {
    replace: "The hourly wage is low, but the tips are quite good.",
    add: ["The minimum wage went up in April."]
  },
  "en-b1-0077": {
    add: [
      "His new job comes with a salary of forty thousand a year.",
      "She asked for a higher salary after two years in the role.",
    ],
  },
  "en-b1-0078": {
    replace: "The bank refused the loan because he had no steady income.",
    add: ["They took out a loan to pay for the kitchen."]
  },
  "en-b1-0079": { add: ["The bus fare has gone up twice this year."] },
  "en-b1-0080": { add: ["We paid a deposit of two hundred pounds on the flat."] },
  "en-b1-0081": { add: ["The shop gave me a refund because the jacket was torn."] },
  "en-b1-0082": { add: ["She signed a two-year contract with the company in May."] },
  "en-b1-0083": { add: ["He bought the car on credit and paid it off over three years."] },
  "en-b1-0084": { add: ["Those boots were a real bargain at half price."] },
  "en-b1-0085": {
    add: [
      "We cannot afford a new car this year.",
      "She could not afford the rent on her own.",
    ],
  },
  "en-b1-0086": { add: ["The hotel charges extra for breakfast."] },
  "en-b1-0087": { add: ["He carried the groceries up four flights of stairs."] },
  "en-b1-0088": { add: ["You will need to change some currency before you fly."] },
  "en-b1-0089": { add: ["We spent the afternoon at the mall looking for shoes."] },
  "en-b1-0090": { add: ["Every item in the sale was reduced by half."] },
  "en-b1-0091": { add: ["Check the label to see if the jumper can go in the machine."] },
  "en-b1-0092": { add: ["The bank has opened a new branch near the station."] },
  "en-b1-0093": {
    replace: "The soldier stood at the gate for the whole night.",
    add: ["Two soldiers helped the villagers clear the road."],
  },
  "en-b1-0094": { add: ["The detective asked us where we had been that evening."] },
  "en-b1-0095": {
    replace: "The keeper feeds the animals before the gates open.",
    add: ["The keeper of the lighthouse lived there alone for years."]
  },
  "en-b1-0096": {
    replace: "Farming is hard work in this part of the country.",
    add: ["They changed their farming methods to use less water."],
  },
  "en-b1-0097": { add: ["The butcher cut the meat into thin slices for us."] },
  "en-b1-0098": {
    replace: "She worked as a reporter for the city paper for six years.",
    add: ["A reporter from the local paper called to ask about the fire."]
  },
  "en-b1-0099": { add: ["The seller agreed to leave the furniture in the flat."] },
  "en-b1-0100": { add: ["There were three buyers interested in the house."] },
  "en-b1-0101": { add: ["The saleswoman found my size in the back of the shop."] },
  "en-b1-0102": { add: ["The salesman explained the difference between the two models."] },
  "en-b1-0103": { add: ["The sailors were glad to see land after three weeks at sea."] },
  "en-b1-0104": { add: ["She works part-time while she finishes her studies."] },
  "en-b1-0105": {
    replace: "The builder promised the roof would be finished by Friday.",
    add: ["The builder said the roof would take two weeks."]
  },
  "en-b1-0106": { add: ["The baker starts work at four in the morning."] },
  "en-b1-0107": { add: ["The politician refused to answer questions about the budget."] },
  "en-b1-0108": { add: ["My brother and I never discuss politics at dinner."] },
  "en-b1-0109": {
    replace: "My instructor says I am finally ready for the driving test.",
    add: ["My driving instructor says I need more practice on roundabouts."]
  },
  "en-b1-0110": { add: ["The hairdresser cut too much off the back."] },
  "en-b1-0111": { add: ["The director asked for one more take of the final scene."] },
  "en-b1-0112": { add: ["The scientists published their results after five years of work."] },
  "en-b1-0113": { add: ["He has been unemployed since the factory closed."] },
  "en-b1-0114": {
    replace: "It takes an experienced eye to spot a mistake like that.",
    add: ["We need an experienced driver for this route."]
  },
  "en-b1-0115": { add: ["Every employee gets two weeks of paid holiday."] },
  "en-b1-0116": { add: ["She applied for three jobs before she got an interview."] },
  "en-b1-0117": { add: ["Teaching is a profession that demands a lot of patience."] },
  "en-b1-0118": { add: ["He quit his job and moved to the coast."] },
  "en-b1-0119": { add: ["The officer asked to see my licence."] },
  "en-b1-0120": { add: ["The spy passed the documents to a contact in the park."] },
  "en-b1-0121": { add: ["The pirates attacked the ship just before dawn."] },
  "en-b1-0122": { add: ["The photos look professional even though they were taken on a phone."] },
  "en-b1-0123": {
    add: [
      "Her application for the course arrived after the deadline.",
      "You can fill in the application online in about ten minutes.",
    ],
  },
  "en-b1-0124": { add: ["He updated his CV before applying for the manager's job."] },
  "en-b1-0125": { add: ["Keep your résumé to two pages at most."] },
  "en-b1-0126": { add: ["The hairstylist suggested a shorter cut for summer."] },
  "en-b1-0127": { add: ["A guard checked our bags at the entrance."] },
  "en-b1-0128": {
    replace: "The agency found him work within two weeks of his call.",
    add: ["She found the flat through a letting agency."]
  },
  "en-b1-0129": { add: ["The chemist said I should take the tablets with food."] },
  "en-b1-0130": {
    replace: "They hired an expert to look at the cracks in the wall.",
    add: ["She is an expert on ancient coins."]
  },
  "en-b1-0131": { add: ["My employer pays for my train ticket."] },
  "en-b1-0132": { add: ["The centre helps young people find employment."] },
  "en-b1-0133": {
    replace: "The assistant booked the room and confirmed the time in writing.",
    add: ["The assistant brought the files I asked for."]
  },
  "en-b1-0134": {
    add: [
      "I have an interview on Monday morning at ten.",
      "The interview lasted an hour and they asked about my last job.",
    ],
  },
  "en-b1-0135": { add: ["The journalist interviewed three families for the story."] },
  "en-b1-0136": { add: ["Firefighters arrived within five minutes of the call."] },
  "en-b1-0137": { add: ["The musicians tuned their instruments before the show."] },
  "en-b1-0138": {
    replace: "The writer answered questions for an hour after the reading.",
    add: ["The writer spent five years on her second book."]
  },
  "en-b1-0139": { add: ["The travel agent found us a cheaper flight."] },
  "en-b1-0140": { add: ["The factory employs over two hundred people."] },
  "en-b1-0141": { add: ["The service in that restaurant is slow but the food is good."] },
  "en-b1-0142": { add: ["My working hours change every week."] },
  "en-b1-0143": { add: ["Unemployment in the region has fallen since the new factory opened."] },
  "en-b1-0144": { add: ["Her lawyer advised her not to sign anything yet."] },
  "en-b1-0145": { add: ["He studied engineering because he liked solving problems."] },
  "en-b1-0146": { add: ["The designer chose pale colours for the whole room."] },
  "en-b1-0147": { add: ["The city is famous for its modern architecture."] },
  "en-b1-0148": {
    add: [
      "Our accountant files the paperwork every January.",
      "She trained as an accountant before she opened the shop.",
    ],
  },
  "en-b1-0149": {
    replace: "The town grew around the coal industry.",
    add: ["Tourism now brings in more money than industry does."],
  },
  "en-b1-0150": {
    add: [
      "The company is in serious financial trouble.",
      "She keeps her financial papers in one folder.",
    ],
  },  "en-b1-0151": {
    add: [
      "Her career in banking lasted almost twenty years.",
      "He took a career break to look after his father.",
    ],
  },
  "en-b1-0152": { add: ["The two countries have traded with each other for centuries."] },
  "en-b1-0153": { add: ["Teaching suits her because she loves explaining things."] },
  "en-b1-0154": { add: ["The band entertained the guests until midnight."] },
  "en-b1-0155": { add: ["There was no entertainment on the flight, so I read."] },
  "en-b1-0156": {
    add: [
      "She studied law before she joined the family business.",
      "The new law will come into force next January.",
    ],
  },
  "en-b1-0157": { add: ["Tourism brings thousands of visitors to the island each summer."] },
  "en-b1-0158": { add: ["The crew helped us find our seats before take-off."] },
  "en-b1-0159": { add: ["The architect showed us three designs for the extension."] },
  "en-b1-0160": {
    replace: "The brochure promised a sea view, but we got the car park.",
    add: ["I picked up a brochure about the walking tours at the hotel."]
  },
  "en-b1-0161": {
    replace: "He took a handkerchief from his pocket and wiped his face.",
    add: ["He always carries a clean handkerchief in his pocket."]
  },
  "en-b1-0162": {
    add: [
      "His collar was too tight, so he loosened it.",
      "The dog had a red collar with a small bell.",
    ],
  },
  "en-b1-0163": { add: ["She undressed the baby and put him in the bath."] },
  "en-b1-0164": { add: ["I packed socks, underwear and two shirts for the trip."] },
  "en-b1-0165": {
    replace: "The new logo appears on every letter the company sends out.",
    add: ["The new logo is much easier to read from a distance."]
  },
  "en-b1-0166": { add: ["She fixed the notice to the board with a pin."] },
  "en-b1-0167": { add: ["Take a pullover with you because it gets cold at night."] },
  "en-b1-0168": {
    add: [
      "A button came off my coat, so I sewed it back on.",
      "Press the button when the light turns green.",
    ],
  },
  "en-b1-0169": { add: ["She bought a new pair of pantyhose for the interview."] },
  "en-b1-0170": { add: ["His collection of old maps fills two cupboards."] },
  "en-b1-0171": { add: ["The invitation says casual, so jeans are fine."] },
  "en-b1-0172": {
    replace: "Fashionable clothes were never important to my father.",
    add: ["That restaurant has become fashionable since the film was shot there."],
  },
  "en-b1-0173": {
    replace: "My grandmother keeps an old-fashioned clock in the hall.",
    add: ["Some people think it is old-fashioned to write letters by hand."],
  },
  "en-b1-0174": { add: ["They rent a flat on the third floor with a balcony."] },
  "en-b1-0175": { add: ["These trousers feel tight after the holidays."] },
  "en-b1-0176": { add: ["He wore a shirt with thin blue stripes."] },
  "en-b1-0177": { add: ["The ink has stained the sleeve of my best shirt."] },
  "en-b1-0178": { add: ["He packed three pairs of underpants for the weekend."] },
  "en-b1-0179": { add: ["My mother knitted me a scarf for the winter."] },
  "en-b1-0180": { add: ["He pulled his sweatshirt over his head and went out."] },
  "en-b1-0181": { add: ["A cotton shirt is better than polyester in hot weather."] },
  "en-b1-0182": { add: ["There is a coffee stain on the arm of the sofa."] },
  "en-b1-0183": { add: ["The dress has small white spots on a dark background."] },
  "en-b1-0184": { add: ["A well-dressed man asked me for directions."] },
  "en-b1-0185": { add: ["Wear loose clothes so you can move easily."] },
  "en-b1-0186": { add: ["We decorated the kitchen ourselves over the summer."] },
  "en-b1-0187": { add: ["This material keeps you warm even when it rains."] },
  "en-b1-0188": { add: ["The design on the plate is painted by hand."] },
  "en-b1-0189": { add: ["I like the style of that old building near the river."] },
  "en-b1-0190": { add: ["Short jackets are the latest trend this autumn."] },
  "en-b1-0191": { add: ["Can you sew a button on for me?"] },
  "en-b1-0192": {
    replace: "She wore a silk scarf that her grandmother had given her.",
    add: ["She wore a silk dress to her sister's wedding."]
  },
  "en-b1-0193": { add: ["The shop is no longer open on Sundays."] },
  "en-b1-0194": { add: ["It rained for days and the river rose quickly."] },
  "en-b1-0195": { add: ["The baby cried all day long, so nobody slept."] },
  "en-b1-0196": {
    replace: "Once upon a time, this street was full of small shops.",
    add: ["Once upon a time a fisherman found a golden box in the water."]
  },
  "en-b1-0197": { add: ["They promised to stay friends forever."] },
  "en-b1-0198": { add: ["You can stay as long as you keep the room tidy."] },
  "en-b1-0199": { add: ["It took ages to get through the traffic."] },
  "en-b1-0200": { add: ["He read the letter again and then put it away."] },
  "en-b1-0201": { add: ["Send me the figures as soon as possible."] },
  "en-b1-0202": { add: ["Both of us spoke at the same time and then laughed."] },
  "en-b1-0203": { add: ["At first I found the work difficult, but it is easier now."] },
  "en-b1-0204": { add: ["She knew at once that something was wrong."] },
  "en-b1-0205": { add: ["Whenever it rains, the roof leaks in the hallway."] },
  "en-b1-0206": { add: ["While I was cooking, the phone rang three times."] },
  "en-b1-0207": { add: ["Lately he has been arriving late almost every day."] },
  "en-b1-0208": { add: ["Some day I will visit the village where my father was born."] },
  "en-b1-0209": { add: ["So far we have raised two thousand pounds for the school."] },
  "en-b1-0210": { add: ["Later on we found out that the train had been cancelled."] },
  "en-b1-0211": { add: ["Please play that song once more before you go."] },
  "en-b1-0212": { add: ["The football season starts again in August."] },
  "en-b1-0213": { add: ["She rarely eats out because she prefers cooking."] },
  "en-b1-0214": { add: ["He frequently forgets where he has parked the car."] },
  "en-b1-0215": { add: ["Nowadays most people book their tickets online."] },
  "en-b1-0216": { add: ["Meanwhile, the children were setting the table."] },
  "en-b1-0217": { add: ["We hardly ever watch television in the evening."] },
  "en-b1-0218": { add: ["A recent study found that young people sleep less."] },
  "en-b1-0219": {
    replace: "We made an overnight stop in Paris on the way south.",
    add: ["The letter arrived overnight, so he had it by Friday."]
  },
  "en-b1-0220": {
    replace: "He took a temporary job while looking for something permanent.",
    add: ["He is doing a temporary job at the post office."]
  },
  "en-b1-0221": { add: ["The annual report comes out at the end of March."] },
  "en-b1-0222": { add: ["During that period he lived with his grandparents."] },
  "en-b1-0223": { add: ["I check my monthly spending at the end of every month."] },
  "en-b1-0224": { add: ["They recently moved to a smaller house near the park."] },
  "en-b1-0225": {
    replace: "In English, advice is an uncountable noun, so you cannot say an advice.",
    add: ["The teacher explained that information is an uncountable noun."],
  },
  "en-b1-0226": { add: ["Underline the words you do not know and look them up later."] },
  "en-b1-0227": {
    replace: "Children learn the alphabet long before they can read properly.",
    add: ["Children learn the alphabet before they learn to read."]
  },
  "en-b1-0228": { add: ["Your punctuation is good, but you need more paragraphs."] },
  "en-b1-0229": {
    replace: "Every word on the list contains a long vowel.",
    add: ["The word bread has a short vowel sound."]
  },
  "en-b1-0230": {
    replace: "The name begins with a consonant, not a vowel.",
    add: ["Some children find it hard to say two consonants together."]
  },
  "en-b1-0231": { add: ["Use the pronoun they when you talk about a group."] },
  "en-b1-0232": { add: ["The preposition in changes meaning in several phrases."] },
  "en-b1-0233": { add: ["Modals like should and could do not take an s in the third person."] },
  "en-b1-0234": { add: ["After some verbs you must use the infinitive with to."] },
  "en-b1-0235": { add: ["Write the proper noun with a capital letter at the start."] },
  "en-b1-0236": { add: ["Put a dot after the abbreviation, then a space."] },
  "en-b1-0237": { add: ["Add a comma before the word but in a long sentence."] },
  "en-b1-0238": { add: ["Her pronunciation improved after six months in London."] },
  "en-b1-0239": { add: ["This paragraph needs a clearer topic sentence."] },
  "en-b1-0240": { add: ["That phrase sounds rude if you say it to a stranger."] },
  "en-b1-0241": { add: ["Its is the possessive form of it, without an apostrophe."] },
  "en-b1-0242": { add: ["Every question mark in your essay should follow a real question."] },
  "en-b1-0243": { add: ["Use the article the when you mean a specific building."] },
  "en-b1-0244": {
    replace: "The past tense of go is went, which learners often get wrong.",
    add: ["In this tense we use have with the past participle."],
  },
  "en-b1-0245": { add: ["I cannot pronounce the name of that village."] },
  "en-b1-0246": { add: ["The passive is useful when you do not know who did it."] },
  "en-b1-0247": { add: ["The verb needs an object to make sense in that sentence."] },
  "en-b1-0248": { add: ["This word has a different meaning in medicine."] },
  "en-b1-0249": { add: ["Her education was interrupted by the war."] },
  "en-b1-0250": { add: ["Your handwriting is easier to read when you use a pen."] },
  "en-b1-0251": {
    replace: "The written exam lasts two hours and offers no choice of questions.",
    add: ["The written test takes an hour and has forty questions."]
  },
  "en-b1-0252": { add: ["The topic of the essay was life in a big city."] },
  "en-b1-0253": {
    replace: "New staff get three weeks of training before they start.",
    add: ["She is training for the marathon in October."],
  },
  "en-b1-0254": {
    replace: "The examiner allowed a calculator for the second paper.",
    add: ["You are not allowed to use a calculator in this exam."]
  },
  "en-b1-0255": { add: ["The magazine is aimed at readers who love cooking."] },
  "en-b1-0256": { add: ["There are thirty pupils in my daughter's class."] },
  "en-b1-0257": { add: ["The timetable is pinned on the bulletin board by the office."] },
  "en-b1-0258": { add: ["Somebody had written a joke on the message board."] },
  "en-b1-0259": { add: ["Art is no longer part of the curriculum at that school."] },
  "en-b1-0260": { add: ["He starts elementary school in September."] },
  "en-b1-0261": {
    replace: "My cousin starts secondary school in September and is very nervous.",
    add: ["Most children go to secondary school at eleven."]
  },
  "en-b1-0262": { add: ["The lecture on climate change lasted two hours."] },
  "en-b1-0263": { add: ["I have to hand in a two thousand word essay on Friday."] },
  "en-b1-0264": { add: ["The verb go is irregular, so its past is went."] },
  "en-b1-0265": {
    replace: "You will get a certificate when you finish the course.",
    add: ["She framed her certificate and hung it above the desk."]
  },
  "en-b1-0266": { add: ["The ink has run out, so the printer will not work."] },
  "en-b1-0267": { add: ["Your composition is good, but check the spelling."] },
  "en-b1-0268": {
    add: [
      "The professor answered questions for half an hour after the class.",
      "She became a professor of history at thirty-five.",
    ],
  },
  "en-b1-0269": { add: ["Please fill in the questionnaire and leave it at the desk."] },
  "en-b1-0270": { add: ["The final score was three to one."] },
  "en-b1-0271": { add: ["It took me a week to unpack after the move."] },
  "en-b1-0272": {
    replace: "As a foreigner, he needed a permit before he could work there.",
    add: ["As a foreigner he needed to show his passport."]
  },
  "en-b1-0273": { add: ["My visa runs out in March, so I must apply for a new one."] },
  "en-b1-0274": { add: ["Parking near the station is expensive during the week."] },
  "en-b1-0275": {
    add: [
      "The jet took off twenty minutes late.",
      "A private jet was waiting on the runway.",
    ],
  },
  "en-b1-0276": {
    add: [
      "We went through customs in less than ten minutes.",
      "Customs officers opened two of our suitcases.",
    ],
  },
  "en-b1-0277": { add: ["Her arrival changed the mood of the whole meeting."] },
  "en-b1-0278": { add: ["The windshield was frozen, so he waited for the engine to warm up."] },
  "en-b1-0279": { add: ["There was no signpost, so we took the wrong road."] },
  "en-b1-0280": { add: ["Cyclists should not ride on the sidewalk."] },
  "en-b1-0281": { add: ["He pressed the brake hard when the dog ran into the road."] },
  "en-b1-0282": { add: ["The air conditioning was so cold that I put my jacket on."] },
  "en-b1-0283": { add: ["A truck blocked the narrow street for an hour."] },
  "en-b1-0284": { add: ["The airline lost my suitcase on the way to Rome."] },
  "en-b1-0285": { add: ["We stayed in a hostel near the station for two nights."] },
  "en-b1-0286": { add: ["Please fasten your seat belt before we leave."] },
  "en-b1-0287": { add: ["The border between the two countries is open at weekends."] },
  "en-b1-0288": {
    add: [
      "We sailed along the coast for three days.",
      "The sail was torn, so we rowed back to shore.",
    ],
  },
  "en-b1-0289": { add: ["The bus departs from outside the library every hour."] },
  "en-b1-0290": { add: ["Our baggage arrived a day after we did."] },
  "en-b1-0291": {
    add: [
      "The resort was full of families in August.",
      "They spent a week at a ski resort in the mountains.",
    ],
  },
  "en-b1-0292": {
    add: [
      "The departure was delayed by two hours because of fog.",
      "We met at the airport an hour before departure.",
    ],
  },
  "en-b1-0293": {
    add: [
      "She brought back a small souvenir from every city she visited.",
      "The shop sells souvenirs made by local families.",
    ],
  },
  "en-b1-0294": { add: ["They hitchhiked to the coast with almost no money."] },
  "en-b1-0295": { add: ["We were stuck in a traffic jam for over an hour."] },
  "en-b1-0296": { add: ["The new crossing makes it safer for pedestrians."] },
  "en-b1-0297": { add: ["Public transportation here is cheap and reliable."] },
  "en-b1-0298": { add: ["The hotel is popular with business travelers."] },
  "en-b1-0299": { add: ["The land behind the house has never been built on."] },
  "en-b1-0300": { add: ["We went backpacking in the hills for a week."] },
  "en-b1-0301": { add: ["A backpacker asked me where the cheap hostels were."] },
  "en-b1-0302": {
    add: [
      "Immigration officers checked our passports at the gate.",
      "The government has promised to reduce immigration this year.",
    ],
  },
  "en-b1-0303": { add: ["They took a cruise around the islands for their anniversary."] },
  "en-b1-0304": {
    replace: "Her books are internationally known and have been widely translated.",
    add: ["The band is internationally known but still lives here."]
  },
  "en-b1-0305": { add: ["He was fined for speeding on the motorway."] },
  "en-b1-0306": {
    add: [
      "We took a cab from the station to the hotel.",
      "The cab arrived ten minutes late.",
    ],
  },
  "en-b1-0307": { add: ["The crossing was calm, so nobody felt sick."] },
  "en-b1-0308": { add: ["I have a reservation for two at eight o'clock."] },
  "en-b1-0309": {
    replace: "We took the ferry across the water just after sunrise.",
    add: ["The ferry leaves every hour until midnight."]
  },
  "en-b1-0310": { add: ["We slept in a small cabin by the lake."] },
  "en-b1-0311": { add: ["The distance between the two villages is about five kilometres."] },
  "en-b1-0312": { add: ["Fuel has become much more expensive this year."] },
  "en-b1-0313": { add: ["Travel by rail is often cheaper than flying."] },
  "en-b1-0314": { add: ["Only emergency vehicles may use this road."] },
  "en-b1-0315": { add: ["I would like to reserve a table for four."] },
  "en-b1-0316": {
    add: [
      "The van was too high for the car park entrance.",
      "He loads the van every morning before six.",
    ],
  },
  "en-b1-0317": {
    replace: "The company pays for transportation between the hotel and the site.",
    add: ["The hotel offers free transportation to the airport."]
  },
  "en-b1-0318": {
    add: [
      "She went abroad for the first time at nineteen.",
      "Studying abroad changed the way he saw his own country.",
    ],
  },
  "en-b1-0319": { add: ["The narrow street was difficult to drive through."] },
  "en-b1-0320": {
    replace: "Our destination was a small village two hours further north.",
    add: ["Our final destination was a village near the border."]
  },
  "en-b1-0321": { add: ["Every winter the same cycle of illness goes round the office."] },
  "en-b1-0322": { add: ["My parents visit us every second weekend."] },
  "en-b1-0323": { add: ["Two cars were involved in a crash on the bridge."] },
  "en-b1-0324": { add: ["The village is small but very charming."] },
  "en-b1-0325": { add: ["He told his family he was gay when he was twenty."] },
  "en-b1-0326": { add: ["Her grandfather was an alcoholic for most of his life."] },
  "en-b1-0327": { add: ["Most customers said they were satisfied with the service."] },
  "en-b1-0328": { add: ["She was delighted when her brother arrived unexpectedly."] },
  "en-b1-0329": {
    replace: "That was an unkind thing to say about her work.",
    add: ["It was unkind of me to laugh at his mistake."]
  },
  "en-b1-0330": { add: ["A middle-aged couple moved in next door last month."] },
  "en-b1-0331": { add: ["He seemed uninterested in anything I suggested."] },
  "en-b1-0332": { add: ["The tablets made me sleepy, so I went to bed early."] },
  "en-b1-0333": { add: ["She felt lonely after her friends moved away."] },
  "en-b1-0334": { add: ["Her brother is a handsome man with a quiet voice."] },
  "en-b1-0335": { add: ["The frightened child would not let go of her hand."] },
  "en-b1-0336": { add: ["I was terrified of the dark when I was small."] },
  "en-b1-0337": { add: ["Everyone looked relaxed after the exam was over."] },
  "en-b1-0338": {
    replace: "The building has a ramp for disabled visitors.",
    add: ["He has been disabled since a car accident in 2015."],
  },
  "en-b1-0339": { add: ["I am hopeless at remembering birthdays."] },
  "en-b1-0340": { add: ["A careless mistake on the form cost me two weeks."] },
  "en-b1-0341": { add: ["We are hopeful that the weather will improve by Sunday."] },
  "en-b1-0342": {
    add: [
      "The car has a powerful engine but uses little fuel.",
      "She made a powerful speech about the housing crisis.",
    ],
  },
  "en-b1-0343": { add: ["He is smart enough to see the problem straight away."] },
  "en-b1-0344": { add: ["Two students were absent from class today."] },
  "en-b1-0345": { add: ["It was cruel to leave the dog alone all day."] },
  "en-b1-0346": {
    add: [
      "That was a clever way to save money on heating.",
      "She is clever with her hands and made the shelves herself.",
    ],
  },
  "en-b1-0347": { add: ["I am certain that I locked the door this morning."] },
  "en-b1-0348": {
    add: [
      "It was brave of her to speak first at the meeting.",
      "The brave driver pulled two children out of the water.",
    ],
  },
  "en-b1-0349": { add: ["He has a busy social life but few close friends."] },
  "en-b1-0350": { add: ["Our daughter is independent and does not ask for help."] },
  "en-b1-0351": { add: ["Damn, I have left my phone at home."] },
  "en-b1-0352": {
    replace: "Cheers! The results came out better than any of us hoped.",
    add: ["Cheers, that was a great evening."]
  },
  "en-b1-0353": {
    replace: "It takes courage to change one's mind after a decision.",
    add: ["The ability to change one's mind is a sign of maturity."],
  },
  "en-b1-0354": { add: ["For the next two weeks I will be in charge of the shop."] },
  "en-b1-0355": { add: ["The doctor is seeing another patient at the moment."] },
  "en-b1-0356": { add: ["The children were curious about the box on the table."] },
  "en-b1-0357": { add: ["He was in a good mood after the phone call."] },
  "en-b1-0358": { add: ["Use a gentle voice, because the baby is almost asleep."] },
  "en-b1-0359": { add: ["I felt like a fool when I realized my mistake."] },
  "en-b1-0360": { add: ["It was a silly thing to say and she apologized."] },
  "en-b1-0361": { add: ["Nobody asks stupid questions in this class."] },
  "en-b1-0362": { add: ["I was awake until two in the morning."] },
  "en-b1-0363": { add: ["By nine o'clock the children were asleep."] },
  "en-b1-0364": { add: ["She had a brilliant idea for the school fair."] },
  "en-b1-0365": { add: ["We are grateful for all the help you gave us."] },
  "en-b1-0366": {
    add: [
      "Wear sensible shoes if you are walking to the village.",
      "It was sensible of her to save some money each month.",
    ],
  },
  "en-b1-0367": { add: ["The view from the top was gorgeous in the evening light."] },
  "en-b1-0368": { add: ["There is fierce competition for places at that school."] },
  "en-b1-0369": { add: ["The market is lively on Saturday mornings."] },
  "en-b1-0370": { add: ["I am not very sociable in the first hour of a party."] },
  "en-b1-0371": { add: ["This car is old but very reliable."] },
  "en-b1-0372": { add: ["It was selfish of him to take the last ticket."] },
  "en-b1-0373": {
    add: [
      "She was generous with her time and helped everyone.",
      "A generous neighbour brought us bread and milk.",
    ],
  },
  "en-b1-0374": { add: ["The staff at the desk were helpful and patient."] },
  "en-b1-0375": { add: ["My easy-going brother never worries about deadlines."] },
  "en-b1-0376": {
    add: [
      "He was too shy to ask the teacher for help.",
      "Our shy neighbour finally came to dinner.",
    ],
  },
  "en-b1-0377": { add: ["The waiter was unfriendly, so we did not leave a tip."] },
  "en-b1-0378": { add: ["She is creative and makes her own birthday cards."] },
  "en-b1-0379": { add: ["He stays active by walking to work every day."] },
  "en-b1-0380": { add: ["I felt miserable for a week after the flu."] },
  "en-b1-0381": {
    add: [
      "She is scared of flying but loves trains.",
      "The dog gets scared when it hears thunder.",
    ],
  },
  "en-b1-0382": { add: ["Above all, make sure you have enough water."] },
  "en-b1-0383": { add: ["What about the bill - who is going to pay it?"] },
  "en-b1-0384": { add: ["I met an old friend at the station by chance."] },
  "en-b1-0385": { add: ["He was embarrassed when he forgot her name."] },
  "en-b1-0386": { add: ["We were shocked at how much the repairs would cost."] },
  "en-b1-0387": { add: ["She was disappointed with her exam results."] },
  "en-b1-0388": { add: ["He gets annoyed when people are late."] },
  "en-b1-0389": {
    add: [
      "She is a talented cook who trained in Lyon.",
      "The most talented players were chosen for the team.",
    ],
  },
  "en-b1-0390": {
    add: [
      "His parents are very proud of him.",
      "She was proud of finishing the race in the rain.",
    ],
  },
  "en-b1-0391": { add: ["I was confused by the instructions on the form."] },
  "en-b1-0392": { add: ["We were amazed at how quickly the house sold."] },
  "en-b1-0393": { add: ["She is intelligent and asks very good questions."] },
  "en-b1-0394": { add: ["He was unlucky with the weather on his holiday."] },
  "en-b1-0395": { add: ["I felt ashamed that I had not called her."] },
  "en-b1-0396": { add: ["She is confident that the plan will work."] },
  "en-b1-0397": { add: ["Be honest with me about what happened."] },
  "en-b1-0398": { add: ["We need a realistic plan we can afford."] },
  "en-b1-0399": { add: ["He felt guilty about missing his son's birthday."] },
  "en-b1-0400": {
    add: [
      "She was jealous of her sister's new job.",
      "He gets jealous when I spend time with my friends.",
    ],
  },
  "en-b1-0401": { add: ["She is always cheerful, even on a Monday morning."] },
  "en-b1-0402": {
    replace: "Reading before bed has become a habit.",
    add: ["He has a habit of leaving the lights on."],
  },
  "en-b1-0403": { add: ["The twins look so alike that their teachers confuse them."] },
  "en-b1-0404": { add: ["He speaks English with a slight Italian accent."] },
  "en-b1-0405": {
    add: [
      "I get nervous before I have to speak in public.",
      "She was nervous about the interview all week.",
    ],
  },
  "en-b1-0406": { add: ["My parents were strict about homework."] },
  "en-b1-0407": {
    add: [
      "He was anxious about the results of the test.",
      "Waiting for the phone to ring made her anxious.",
    ],
  },
  "en-b1-0408": {
    replace: "This sweater was knitted by hand by my grandmother.",
    add: ["The letters were written by hand and sent by post."],
  },
  "en-b1-0409": { add: ["Some fruits, for instance mangoes, are cheaper in summer."] },
  "en-b1-0410": { add: ["How about meeting at six instead of seven?"] },
  "en-b1-0411": { add: ["The journey takes approximately two hours by train."] },
  "en-b1-0412": { add: ["The table was beautifully laid for the guests."] },
  "en-b1-0413": { add: ["The guests were mostly friends of my parents."] },
  "en-b1-0414": { add: ["Curiously, the shop was open at midnight."] },
  "en-b1-0415": { add: ["Normally I leave the house at half past seven."] },
  "en-b1-0416": { add: ["Wherever we go, he finds a bookshop."] },
  "en-b1-0417": { add: ["Take whatever you need from the fridge."] },
  "en-b1-0418": { add: ["If you answer correctly, the light turns green."] },
  "en-b1-0419": { add: ["I accidentally deleted the file this morning."] },
  "en-b1-0420": { add: ["She bravely told the manager what had happened."] },
  "en-b1-0421": { add: ["He angrily denied that he had taken the money."] },
  "en-b1-0422": {
    add: [
      "The match was cancelled due to the rain.",
      "Due to a fault, the train is running late.",
    ],
  },
  "en-b1-0423": { add: ["She spoke briefly about her plans for the year."] },
  "en-b1-0424": { add: ["He was driving dangerously on the wet road."] },
  "en-b1-0425": { add: ["I will definitely come to the party on Saturday."] },
  "en-b1-0426": { add: ["The shop is typically busy at lunchtime."] },
  "en-b1-0427": { add: ["I need to speak to you urgently about the contract."] },
  "en-b1-0428": { add: ["Wash the pan thoroughly before you use it."] },
  "en-b1-0429": { add: ["The children ran excitedly towards the gate."] },
  "en-b1-0430": { add: ["I am terribly sorry for the delay."] },
  "en-b1-0431": { add: ["Let us go someplace quiet for a coffee."] },
  "en-b1-0432": { add: ["The cake was specially made for her birthday."] },
  "en-b1-0433": { add: ["The audience was mainly students."] },
  "en-b1-0434": { add: ["She closed the door softly so as not to wake him."] },
  "en-b1-0435": { add: ["I generally get to work before nine."] },
  "en-b1-0436": { add: ["I cannot say for sure when the parcel will arrive."] },
  "en-b1-0437": { add: ["The hall was fully booked by Thursday."] },
  "en-b1-0438": { add: ["He secretly hoped she would change her plans."] },
  "en-b1-0439": { add: ["It rained heavily all through the night."] },
  "en-b1-0440": { add: ["Hopefully the weather will be better tomorrow."] },
  "en-b1-0441": { add: ["They lived happily in the same house for forty years."] },
  "en-b1-0442": { add: ["Honestly, I do not think we can finish today."] },
  "en-b1-0443": {
    replace: "The children arrived home safely after the trip.",
    add: ["Keep your passport safely in the hotel safe."],
  },
  "en-b1-0444": { add: ["He regularly walks five kilometres before breakfast."] },
  "en-b1-0445": { add: ["It was cold, though the sun was shining."] },
  "en-b1-0446": { add: ["Can you carry all those bags on your own?"] },
  "en-b1-0447": { add: ["On the whole, the feedback from customers was positive."] },
  "en-b1-0448": { add: ["The bus is never on time in the morning."] },
  "en-b1-0449": { add: ["I did not break the glass on purpose."] },
  "en-b1-0450": { add: ["She politely refused the second cup of tea."] },
  "en-b1-0451": {
    replace: "The evening turned out pleasantly warm for the middle of October.",
    add: ["We were pleasantly surprised by the hotel."]
  },
  "en-b1-0452": { add: ["The delay was partly my fault."] },
  "en-b1-0453": { add: ["The jacket fits perfectly, so I will take it."] },
  "en-b1-0454": { add: ["It was not at all what I expected."] },
  "en-b1-0455": { add: ["Luckily, we had packed an umbrella."] },
  "en-b1-0456": { add: ["Fortunately, nobody was hurt in the accident."] },
  "en-b1-0457": { add: ["Amazingly, the old clock still keeps perfect time."] },
  "en-b1-0458": {
    add: [
      "The film was rather long but I enjoyed it.",
      "I would rather stay at home tonight.",
    ],
  },
  "en-b1-0459": { add: ["He spoke so loudly that the whole room turned round."] },
  "en-b1-0460": { add: ["Suddenly the lights went out and everything stopped."] },
  "en-b1-0461": { add: ["The road was closed, therefore we had to take a longer route."] },
  "en-b1-0462": { add: ["I do not know whether he is coming tonight."] },
  "en-b1-0463": { add: ["You can have either tea or coffee, not both."] },
  "en-b1-0464": { add: ["Although it was raining, we walked to the station."] },
  "en-b1-0465": { add: ["Write it down, otherwise you will forget."] },
  "en-b1-0466": { add: ["I could hardly hear him over the traffic."] },
  "en-b1-0467": { add: ["Somehow she managed to find the address without a map."] },
  "en-b1-0468": { add: ["We will go unless it rains."] },
  "en-b1-0469": { add: ["She touched his shoulder lightly and smiled."] },
  "en-b1-0470": { add: ["The two houses stand a hundred metres apart."] },
  "en-b1-0471": { add: ["He kindly offered to drive us to the airport."] },
  "en-b1-0472": { add: ["It is indeed the best meal I have had here."] },
  "en-b1-0473": { add: ["There was nowhere to sit on the train."] },
  "en-b1-0474": { add: ["Read the sentence aloud so we can hear the rhythm."] },
  "en-b1-0475": { add: ["You should take the doctor's advice seriously."] },
  "en-b1-0476": {
    add: [
      "It is likely that prices will rise again.",
      "She is likely to arrive before noon.",
    ],
  },
  "en-b1-0477": { add: ["Surprisingly, the cheapest hotel was the nicest."] },
  "en-b1-0478": { add: ["I am particularly fond of that old song."] },
  "en-b1-0479": { add: ["The machine will not work unless it is set up properly."] },
  "en-b1-0480": { add: ["He left the room quietly without saying goodbye."] },
  "en-b1-0481": { add: ["I totally forgot about the meeting."] },
  "en-b1-0482": { add: ["You are absolutely right about the address."] },
  "en-b1-0483": { add: ["The exam was fairly easy compared with last year."] },
  "en-b1-0484": { add: ["The instructions were extremely clear."] },
  "en-b1-0485": {
    replace: "I completely forgot that it was her birthday.",
    add: ["The road was completely blocked by snow."],
  },
  "en-b1-0486": { add: ["Obviously, we cannot leave before the meeting ends."] },
  "en-b1-0487": { add: ["Jogging in the park helps her relax after work."] },
  "en-b1-0488": { add: ["He plays sports three times a week."] },
  "en-b1-0489": { add: ["Our team reached the championship final last season."] },
  "en-b1-0490": { add: ["Each competitor had ten minutes to finish the course."] },
  "en-b1-0491": { add: ["The entry fee for the race is fifteen pounds."] },
  "en-b1-0492": { add: ["They are top of the league after six games."] },
  "en-b1-0493": { add: ["The goalkeeper saved two penalties in the second half."] },
  "en-b1-0494": { add: ["We play squash every Thursday after work."] },
  "en-b1-0495": { add: ["He bought a new snowboard for the winter."] },
  "en-b1-0496": { add: ["Windsurfing looks easy until you try it."] },
  "en-b1-0497": { add: ["Diving is popular along this part of the coast."] },
  "en-b1-0498": { add: ["She dived into the pool without hesitating."] },
  "en-b1-0499": { add: ["He is a strong swimmer and crosses the lake every summer."] },
  "en-b1-0500": { add: ["The rider fell off when the horse turned sharply."] },
  "en-b1-0501": {
    replace: "Every morning a cyclist passes the house at six.",
    add: ["A cyclist was hurt at the junction this morning."]
  },
  "en-b1-0502": { add: ["The athletes train for six hours a day."] },
  "en-b1-0503": {
    replace: "She became champion at the age of nineteen and retired at twenty-two.",
    add: ["She became champion of the region at nineteen."]
  },
  "en-b1-0504": { add: ["The captain spoke to the team before the match."] },
  "en-b1-0505": {
    add: [
      "The children played basketball on the court behind the school.",
      "The case will go to court in September.",
    ],
  },
  "en-b1-0506": { add: ["I do not have the energy to go out tonight."] },
  "en-b1-0507": { add: ["We learned to ski on a small slope near the village."] },
  "en-b1-0508": { add: ["The coach changed the team at half time."] },
  "en-b1-0509": { add: ["The judge asked the witness to speak more slowly."] },
  "en-b1-0510": { add: ["The temple on the hill is over a thousand years old."] },
  "en-b1-0511": {
    replace: "His prayer was answered sooner than he had expected.",
    add: ["She said a short prayer before the meal."]
  },
  "en-b1-0512": {
    replace: "The priest spoke to the family after the Sunday service.",
    add: ["The priest visited the family every week."]
  },
  "en-b1-0513": { add: ["Besides the cost, the journey takes too long."] },
  "en-b1-0514": {
    replace: "There is a small garden in back of the house.",
    add: ["The bags are in back of the car."]
  },
  "en-b1-0515": { add: ["The book is long, in fact it took me a month."] },
  "en-b1-0516": { add: ["I found the letter by accident while cleaning."] },
  "en-b1-0517": { add: ["The flight was delayed because of the fog."] },
  "en-b1-0518": {
    add: [
      "According to the forecast, it will snow tomorrow.",
      "According to her, the shop closes at six.",
    ],
  },
  "en-b1-0519": { add: ["The cat jumped onto the table and knocked over a glass."] },
  "en-b1-0520": { add: ["He left early in order to catch the last train."] },
  "en-b1-0521": { add: ["She applied for a position in the sales team."] },
  "en-b1-0522": { add: ["The team's offense was much better in the second half."] },
  "en-b1-0523": { add: ["My workout takes about forty minutes."] },
  "en-b1-0524": { add: ["Our team beat theirs two nil."] },
  "en-b1-0525": { add: ["The defense held firm for the last twenty minutes."] },
  "en-b1-0526": { add: ["They defended the lead until the final whistle."] },
  "en-b1-0527": { add: ["He made no attempt to apologize."] },
  "en-b1-0528": { add: ["The defeat ended their chances of winning the cup."] },
  "en-b1-0529": { add: ["He shot at the goal from thirty metres."] },
  "en-b1-0530": { add: ["The runners did four laps of the track."] },
  "en-b1-0531": { add: ["She started gymnastics when she was five."] },
  "en-b1-0532": { add: ["He won the singing contest at school."] },
  "en-b1-0533": {
    replace: "The diver found a piece of the wreck on the seabed.",
    add: ["The diver entered the water without a splash."]
  },
  "en-b1-0534": {
    replace: "He took up boxing when he was fifteen and never stopped.",
    add: ["Boxing is a hard sport to watch in person."]
  },
  "en-b1-0535": { add: ["I like fruit, in particular peaches."] },
  "en-b1-0536": { add: ["We walked instead of taking the bus."] },
  "en-b1-0537": { add: ["I have a question regarding the invoice."] },
  "en-b1-0538": { add: ["Please reply within three working days."] },
  "en-b1-0539": { add: ["We flew to Rome via Zurich."] },
  "en-b1-0540": { add: ["The village is beyond those hills."] },
  "en-b1-0541": { add: ["Despite the rain, the match went ahead."] },
  "en-b1-0542": { add: ["Africa is the second largest continent."] },
  "en-b1-0543": { add: ["Stick the list on the fridge so you do not forget."] },
  "en-b1-0544": {
    replace: "The notebook is made from recycled paper.",
    add: ["We bought recycled chairs for the garden."],
  },
  "en-b1-0545": { add: ["The children played in the sand all afternoon."] },
  "en-b1-0546": { add: ["The scenery along the coast road is beautiful."] },
  "en-b1-0547": { add: ["He threw a stone into the river."] },
  "en-b1-0548": { add: ["A huge wave broke over the front of the boat."] },
  "en-b1-0549": { add: ["The waterfall is best seen after heavy rain."] },
  "en-b1-0550": { add: ["We drove through a long tunnel under the mountain."] },
  "en-b1-0551": { add: ["The port handles thousands of containers every week."] },
  "en-b1-0552": { add: ["We sat in the shade of a large tree."] },
  "en-b1-0553": { add: ["A small stream runs behind the house."] },
  "en-b1-0554": { add: ["There was dust on every shelf in the old room."] },
  "en-b1-0555": { add: ["Snow covered the peak until late June."] },
  "en-b1-0556": { add: ["The landscape changes completely after the second village."] },
  "en-b1-0557": { add: ["The valley is green even in the middle of summer."] },
  "en-b1-0558": { add: ["This is the driest place on earth."] },
  "en-b1-0559": {
    add: [
      "We drove along the coast for two hours.",
      "The town on the coast is busy in August.",
    ],
  },
  "en-b1-0560": { add: ["The path became steeper after the bridge."] },
  "en-b1-0561": { add: ["Do not stand too close to the edge of the cliff."] },
  "en-b1-0562": {
    replace: "The canal runs beside the old warehouses near the station.",
    add: ["We walked along the canal to the old market."]
  },
  "en-b1-0563": {
    replace: "The rain forest is home to thousands of species.",
    add: ["They spent a week in the rain forest with a guide."],
  },
  "en-b1-0564": {
    add: [
      "The market was colorful and noisy.",
      "She painted the room in colorful stripes.",
    ],
  },
  "en-b1-0565": {
    replace: "The children ran down the sandy path towards the water.",
    add: ["We walked for miles along the sandy beach."]
  },
  "en-b1-0566": { add: ["He wore a navy blue jacket to the interview."] },
  "en-b1-0567": {
    add: [
      "There were papers all over the floor.",
      "She has travelled all over Europe by train.",
    ],
  },
  "en-b1-0568": { add: ["Do not waste your money on that."] },
  "en-b1-0569": { add: ["The boats returned to the harbor before the storm."] },
  "en-b1-0570": { add: ["The bay is calm enough for children to swim."] },
  "en-b1-0571": {
    add: [
      "A single leaf fell onto the path.",
      "She picked a leaf from the tree and pressed it.",
    ],
  },
  "en-b1-0572": { add: ["We spent the weekend in the countryside."] },
  "en-b1-0573": {
    replace: "Environmental damage is hard to repair.",
    add: ["The school runs an environmental project every spring."],
  },
  "en-b1-0574": { add: ["Take the garbage out before you leave."] },
  "en-b1-0575": { add: ["He threw the wrapper in the trash."] },
  "en-b1-0576": { add: ["Recycling here is collected every second Tuesday."] },
  "en-b1-0577": { add: ["The population of the town has doubled in ten years."] },
  "en-b1-0578": { add: ["There is a hole in my sock."] },
  "en-b1-0579": { add: ["We walked along the shore until sunset."] },
  "en-b1-0580": { add: ["We must look after the planet we live on."] },
  "en-b1-0581": {
    add: [
      "Air pollution is worse in the city centre.",
      "The river has suffered from pollution for years.",
    ],
  },
  "en-b1-0582": {
    add: [
      "They found ancient coins under the field.",
      "The town is built around an ancient wall.",
    ],
  },
  "en-b1-0583": {
    replace: "We sheltered in a cave until the worst of the rain passed.",
    add: ["The cave stays cool even on the hottest day."]
  },
  "en-b1-0584": {
    add: [
      "We explored the old part of the city on foot.",
      "He wants to explore the coast by boat.",
    ],
  },
  "en-b1-0585": { add: ["We recycle glass, paper and metal at home."] },
  "en-b1-0586": { add: ["The wheat crop was ruined by the rain."] },
  "en-b1-0587": {
    replace: "They walked for three days through thick jungle to reach the river.",
    add: ["They cut a path through the jungle."]
  },
  "en-b1-0588": {
    replace: "Parking is not allowed in the loading zone outside the shop.",
    add: ["Parking in this zone is limited to one hour."]
  },
  "en-b1-0589": { add: ["She has a real talent for drawing faces."] },
  "en-b1-0590": { add: ["The gate is made of metal and wood."] },
  "en-b1-0591": { add: ["The kitchen was in a terrible mess."] },
  "en-b1-0592": { add: ["Smoke was coming from the kitchen window."] },
  "en-b1-0593": {
    add: [
      "The road was icy, so we drove slowly.",
      "An icy wind came down from the mountains.",
    ],
  },
  "en-b1-0594": { add: ["We had two days of sunshine and then rain."] },
  "en-b1-0595": { add: ["The sunset turned the whole valley orange."] },
  "en-b1-0596": { add: ["We climbed the hill to watch the sunrise."] },
  "en-b1-0597": { add: ["The air was so humid that nothing dried."] },
  "en-b1-0598": {
    replace: "The forecast says it will rain on Sunday.",
    add: ["He listens to the forecast before every flight."],
  },
  "en-b1-0599": { add: ["It poured with rain all morning."] },
  "en-b1-0600": { add: ["A cool breeze came off the water."] },
  "en-b1-0601": {
    replace: "The wind can blow very hard on this coast.",
    add: ["A cold wind began to blow from the east."],
  },
  "en-b1-0602": {
    replace: "The storm brought thunder, lightning and hail within an hour.",
    add: ["Lightning struck the tree at the end of the garden."]
  },
  "en-b1-0603": { add: ["It was freezing, so we stayed indoors."] },
  "en-b1-0604": { add: ["The flood covered the lower half of the village."] },
  "en-b1-0605": { add: ["The weather forecast promised sun for the weekend."] },
  "en-b1-0606": { add: ["The winter has been mild, with very little snow."] },
  "en-b1-0607": { add: ["The thunder woke the baby at three in the morning."] },
  "en-b1-0608": {
    replace: "The climate here is far too wet for growing grapes.",
    add: ["The climate here is dry and hot in summer."]
  },
  "en-b1-0609": { add: ["The atmosphere at the party was relaxed."] },
  "en-b1-0610": {
    add: [
      "The thought of moving house worries him.",
      "She lost the thought halfway through her sentence.",
    ],
  },
  "en-b1-0611": {
    add: [
      "She picked the ripest apples from the tree.",
      "Pick a number between one and ten.",
    ],
  },
  "en-b1-0612": { add: ["I need more sleep than I get."] },
  "en-b1-0613": { add: ["The kitchen smelled of fresh bread."] },
  "en-b1-0614": {
    add: [
      "I realized I had left my keys at home.",
      "She realized at once that he was joking.",
    ],
  },
  "en-b1-0615": { add: ["We solved the problem by sharing the cost."] },
  "en-b1-0616": { add: ["He accepted the offer without asking any questions."] },
  "en-b1-0617": {
    add: [
      "Her teacher encouraged her to enter the competition.",
      "The coach encourages the children to keep trying.",
    ],
  },
  "en-b1-0618": {
    add: [
      "I doubt that the shop will still be open.",
      "There is no doubt that she works hard.",
    ],
  },
  "en-b1-0619": {
    add: [
      "I trust him to look after the flat while we are away.",
      "She does not trust the numbers in that report.",
    ],
  },
  "en-b1-0620": {
    add: [
      "Everything depends on whether the weather holds.",
      "Children depend on their parents for years.",
    ],
  },
  "en-b1-0621": { add: ["He refused to answer the question."] },
  "en-b1-0622": { add: ["Her family supported her through the course."] },
  "en-b1-0623": {
    add: [
      "I did not recognize him with a beard.",
      "The software recognizes handwriting quite well.",
    ],
  },
  "en-b1-0624": { add: ["I respect her for saying what she thought."] },
  "en-b1-0625": { add: ["I suggest we meet an hour earlier."] },
  "en-b1-0626": { add: ["His suggestion was cheaper than mine."] },
  "en-b1-0627": {
    add: [
      "I recommend the fish, which is fresh today.",
      "The doctor recommended more exercise and less salt.",
    ],
  },
  "en-b1-0628": { add: ["She has made good progress with her English."] },
  "en-b1-0629": { add: ["The importance of sleep is often ignored."] },
  "en-b1-0630": {
    add: [
      "We intend to leave early on Friday.",
      "I did not intend to upset anyone.",
    ],
  },
  "en-b1-0631": { add: ["I hope the weather does not disappoint us again."] },
  "en-b1-0632": {
    add: [
      "Do not blame me for the delay.",
      "He blamed the traffic for missing the start.",
    ],
  },
  "en-b1-0633": {
    add: [
      "She persuaded her father to lend her the car.",
      "I cannot persuade him to come with us.",
    ],
  },
  "en-b1-0634": { add: ["It is hard to concentrate with the television on."] },
  "en-b1-0635": { add: ["The government declared a state of emergency."] },
  "en-b1-0636": { add: ["They warned us not to swim after the storm."] },
  "en-b1-0637": {
    add: [
      "He convinced me that the plan would work.",
      "The evidence convinced the jury.",
    ],
  },
  "en-b1-0638": {
    add: [
      "The council approved the plans for the new school.",
      "My parents do not approve of me working nights.",
    ],
  },
  "en-b1-0639": {
    add: [
      "The noise from the street annoys everyone.",
      "It annoys me when people take my seat.",
    ],
  },
  "en-b1-0640": { add: ["I regret not saying goodbye properly."] },
  "en-b1-0641": { add: ["I wonder whether the shop is still open."] },
  "en-b1-0642": {
    add: [
      "He admitted that he had broken the window.",
      "She admitted to being nervous before the match.",
    ],
  },
  "en-b1-0643": {
    add: [
      "The festival attracts visitors from all over the country.",
      "Bright colours attract children.",
    ],
  },
  "en-b1-0644": {
    replace: "The castle is still the main attraction in this part of Wales.",
    add: ["The main attraction of the town is its beach."]
  },
  "en-b1-0645": { add: ["We expect the parcel to arrive on Tuesday."] },
  "en-b1-0646": { add: ["He dislikes waiting in queues."] },
  "en-b1-0647": { add: ["The party was a complete surprise."] },
  "en-b1-0648": { add: ["He showed no interest in the offer."] },
  "en-b1-0649": {
    add: [
      "Remind me to call the bank tomorrow.",
      "She reminded him about the meeting.",
    ],
  },
  "en-b1-0650": { add: ["The rain spoiled our afternoon at the beach."] },
  "en-b1-0651": {
    add: [
      "Let me carry that for you.",
      "Her parents let her stay up late on Fridays.",
    ],
  },
  "en-b1-0652": { add: ["He glanced at his watch and stood up."] },
  "en-b1-0653": { add: ["Could you translate this sentence for me?"] },
  "en-b1-0654": {
    add: [
      "His attitude to work has improved a lot.",
      "The staff have a friendly attitude towards visitors.",
    ],
  },
  "en-b1-0655": { add: ["She smiled when she saw the photograph."] },
  "en-b1-0656": { add: ["I heard someone scream in the street."] },
  "en-b1-0657": { add: ["A tear ran down his cheek."] },
  "en-b1-0658": { add: ["The children behaved well at the wedding."] },
  "en-b1-0659": {
    add: [
      "I admire the way she handles difficult customers.",
      "We stopped to admire the view from the bridge.",
    ],
  },
  "en-b1-0660": { add: ["The assignment is due at the end of the month."] },
  "en-b1-0661": {
    replace: "The arrangements for the wedding are almost finished now.",
    add: ["We made an arrangement to meet on Thursday."]
  },
  "en-b1-0662": { add: ["His appearance had changed since the last photo."] },
  "en-b1-0663": { add: ["The announcement was made just before noon."] },
  "en-b1-0664": { add: ["She is speaking at a conference in Berlin."] },
  "en-b1-0665": { add: ["I had difficulty finding the address."] },
  "en-b1-0666": { add: ["The correction appears at the top of the page."] },
  "en-b1-0667": {
    replace: "Everyone made a contribution to the leaving present for Sara.",
    add: ["Everyone made a small contribution to the present."]
  },
  "en-b1-0668": { add: ["The translation is good but a little formal."] },
  "en-b1-0669": {
    add: [
      "The car is ten years old but in good condition.",
      "The house was left in terrible condition.",
    ],
  },
  "en-b1-0670": { add: ["Working conditions in the factory have improved."] },
  "en-b1-0671": { add: ["In addition, we need two more chairs."] },
  "en-b1-0672": {
    replace: "His explanation for the delay did not convince anyone at the meeting.",
    add: ["Her explanation made the rule easier to understand."]
  },
  "en-b1-0673": { add: ["His presentation lasted half an hour."] },
  "en-b1-0674": { add: ["The preparation took longer than the cooking."] },
  "en-b1-0675": { add: ["You need permission to park here."] },
  "en-b1-0676": { add: ["Her birthday is the only occasion we all meet."] },
  "en-b1-0677": { add: ["The story shows a lot of imagination."] },
  "en-b1-0678": { add: ["We had a long discussion about the budget."] },
  "en-b1-0679": { add: ["The situation improved after the new manager arrived."] },
  "en-b1-0680": {
    add: [
      "Her ambition is to run her own restaurant.",
      "He has no ambition to move to the city.",
    ],
  },
  "en-b1-0681": { add: ["We came to the conclusion that the plan was too expensive."] },
  "en-b1-0682": { add: ["It was the hardest decision of my career."] },
  "en-b1-0683": { add: ["The simplest solution is to share a car."] },
  "en-b1-0684": {
    add: [
      "He paid attention to every detail of the design.",
      "The noise outside drew everyone's attention.",
    ],
  },
  "en-b1-0685": {
    replace: "The description on the website was nothing like the room we got.",
    add: ["The description in the advert was accurate."]
  },
  "en-b1-0686": { add: ["I did not like the ending of the film."] },
  "en-b1-0687": { add: ["There was dirt on the windows after the rain."] },
  "en-b1-0688": { add: ["A stranger asked me for directions."] },
  "en-b1-0689": { add: ["The figures show a small rise in sales."] },
  "en-b1-0690": { add: ["Membership of the club costs fifty pounds a year."] },
  "en-b1-0691": { add: ["There is a possibility that we will move next year."] },
  "en-b1-0692": { add: ["It is impossible to park near the station."] },
  "en-b1-0693": { add: ["She took care of her mother for years."] },
  "en-b1-0694": { add: ["The delivery is expected between nine and eleven."] },
  "en-b1-0695": { add: ["I had a feeling that something was wrong."] },
  "en-b1-0696": { add: ["Finishing the course was a real achievement for him."] },
  "en-b1-0697": { add: ["There has been a clear improvement since the repair."] },
  "en-b1-0698": { add: ["The beauty of the place is that nobody knows about it."] },
  "en-b1-0699": { add: ["The union asked for a pay rise for its members."] },
  "en-b1-0700": {
    add: [
      "The trick is to add the salt at the end.",
      "He showed the children a card trick.",
    ],
  },
  "en-b1-0701": { add: ["Keep the plan a secret until Friday."] },
  "en-b1-0702": { add: ["You have a choice of two sizes."] },
  "en-b1-0703": {
    replace: "Each individual is responsible for their own safety equipment.",
    add: ["Each individual case is looked at separately."]
  },
  "en-b1-0704": { add: ["The children say there is a ghost in the attic."] },
  "en-b1-0705": { add: ["Her voice sounded tired on the phone."] },
  "en-b1-0706": { add: ["We had trouble finding the address."] },
  "en-b1-0707": {
    add: [
      "The medicine had no effect on the pain.",
      "The new road had a big effect on the village.",
    ],
  },
  "en-b1-0708": {
    add: [
      "There is a good chance that it will snow.",
      "Give him a chance to explain.",
    ],
  },
  "en-b1-0709": { add: ["The property has been empty for two years."] },
  "en-b1-0710": { add: ["The long walk gave me a real hunger."] },
  "en-b1-0711": { add: ["The news came as a shock to everyone."] },
  "en-b1-0712": { add: ["Her happiness showed in every photograph."] },
  "en-b1-0713": { add: ["The children's excitement grew as the day approached."] },
  "en-b1-0714": { add: ["His disappointment was obvious after the result."] },
  "en-b1-0715": {
    add: [
      "She has a fear of heights.",
      "His fear of losing the job kept him quiet.",
    ],
  },
  "en-b1-0716": { add: ["In my opinion the second design is better."] },
  "en-b1-0717": {
    add: [
      "Cooking is a skill that takes practice.",
      "The job requires good communication skills.",
    ],
  },
  "en-b1-0718": {
    add: [
      "He made a real effort to be on time.",
      "It took a lot of effort to move the piano.",
    ],
  },
  "en-b1-0719": { add: ["The old factory has been turned into flats."] },
  "en-b1-0720": {
    replace: "Look up is a phrasal verb that means to search for information.",
    add: ["Each phrasal verb in the list comes with an example."],
  },
  "en-b1-0721": { add: ["We looked around the house before deciding."] },
  "en-b1-0722": {
    add: [
      "The team carried out a survey of the street.",
      "They carried out the repairs in one day.",
    ],
  },
  "en-b1-0723": { add: ["She carried on working after everyone left."] },
  "en-b1-0724": {
    add: [
      "We put off the trip until the spring.",
      "Do not put off going to the dentist.",
    ],
  },
  "en-b1-0725": { add: ["He took away the chair so nobody could sit there."] },
  "en-b1-0726": { add: ["Two hundred runners took part in the race."] },
  "en-b1-0727": { add: ["We got in through the back door."] },
  "en-b1-0728": { add: ["They split up after ten years together."] },
  "en-b1-0729": { add: ["She fell over on the ice and hurt her wrist."] },
  "en-b1-0730": { add: ["He fell asleep in front of the television."] },
  "en-b1-0731": { add: ["The old wall fell down in the storm."] },
  "en-b1-0732": {
    add: [
      "We set off before sunrise.",
      "The alarm set off by mistake.",
    ],
  },
  "en-b1-0733": {
    add: [
      "They set up a small business from home.",
      "I set up the printer in five minutes.",
    ],
  },
  "en-b1-0734": { add: ["Do not give up after the first lesson."] },
  "en-b1-0735": { add: ["He gave in and bought the tickets."] },
  "en-b1-0736": { add: ["They gave out free water at the finish line."] },
  "en-b1-0737": { add: ["We went back to the same hotel last summer."] },
  "en-b1-0738": {
    replace: "They decided to blow up the old bridge.",
    add: ["A gas leak can blow up a whole building."],
  },
  "en-b1-0739": { add: ["She could not keep up with the others."] },
  "en-b1-0740": {
    replace: "The teacher handed out the worksheets at the start.",
    add: ["Volunteers hand out blankets at the station."],
  },
  "en-b1-0741": {
    add: [
      "He kept on asking the same question.",
      "The rain kept on falling all afternoon.",
    ],
  },
  "en-b1-0742": { add: ["Please keep off the grass."] },
  "en-b1-0743": { add: ["We started off early to avoid the traffic."] },
  "en-b1-0744": { add: ["They put up a tent in the garden."] },
  "en-b1-0745": { add: ["The meeting went on for three hours."] },
  "en-b1-0746": { add: ["Firefighters put out the fire in ten minutes."] },
  "en-b1-0747": {
    replace: "Switch on the light when you go in.",
    add: ["The heating switches on an hour before we wake up."],
  },
  "en-b1-0748": {
    replace: "Switch off the television and come to the table.",
    add: ["He switched off the engine and waited."],
  },
  "en-b1-0749": {
    replace: "Put back the book where you found it.",
    add: ["She put back the milk and closed the fridge."],
  },
  "en-b1-0750": { add: ["These boots wore out after one winter."] },
  "en-b1-0751": {
    add: [
      "He took out the rubbish before bed.",
      "She took out a loan to buy the van.",
    ],
  },
  "en-b1-0752": { add: ["She was brought up by her grandparents."] },
  "en-b1-0753": { add: ["Hang on a moment, I will check the diary."] },
  "en-b1-0754": {
    add: [
      "I had to take back the shirt because it was too small.",
      "He took back everything he had said.",
    ],
  },
  "en-b1-0755": {
    add: [
      "She turned down the offer of a transfer.",
      "Turn down the radio, please.",
    ],
  },
  "en-b1-0756": { add: ["He turned up late without telling anyone."] },
  "en-b1-0757": { add: ["The concert takes place in the park on Sunday."] },
  "en-b1-0758": { add: ["The car broke down on the motorway."] },
  "en-b1-0759": {
    replace: "If you keep practising, that dream might come true one day.",
    add: ["Her dream of opening a shop came true last year."]
  },
  "en-b1-0760": { add: ["Let us take a break and come back at four."] },
  "en-b1-0761": {
    replace: "She moved closer to take advantage of the shade.",
    add: ["He was quick to take advantage of the cheaper fares."],
  },
  "en-b1-0762": { add: ["Hand in your forms by Friday."] },
  "en-b1-0763": { add: ["The factory shut down in 2019."] },
  "en-b1-0764": { add: ["The results come out next week."] },
  "en-b1-0765": { add: ["The van caught fire on the motorway."] },
  "en-b1-0766": { add: ["Hurry up or we will miss the train."] },
  "en-b1-0767": {
    replace: "Please send back the form by Friday.",
    add: ["They sent back the soup because it was cold."],
  },
  "en-b1-0768": {
    add: [
      "The cable connects the laptop to the screen.",
      "A cable came loose and the internet stopped.",
    ],
  },
  "en-b1-0769": { add: ["The technology is new, so prices are still high."] },
  "en-b1-0770": { add: ["The experiment failed twice before it worked."] },
  "en-b1-0771": { add: ["A virus wiped the files from his laptop."] },
  "en-b1-0772": {
    replace: "Every user needs a name and a password.",
    add: ["The app asks each user to agree to the terms."],
  },
  "en-b1-0773": {
    replace: "The heating system broke down in the middle of the coldest week.",
    add: ["The heating system needs replacing."]
  },
  "en-b1-0774": { add: ["A robot now packs the boxes in that warehouse."] },
  "en-b1-0775": { add: ["The graphics in the new game look almost real."] },
  "en-b1-0776": {
    replace: "She found the job through a social network.",
    add: ["Nobody posts holiday photos on that social network any more."],
  },
  "en-b1-0777": { add: ["Pull the plug out before you open the machine."] },
  "en-b1-0778": {
    replace: "An electrical fault caused the fire.",
    add: ["The electrical work must be done by a qualified person."],
  },
  "en-b1-0779": { add: ["The blogger wrote about food in small towns."] },
  "en-b1-0780": { add: ["She started a blog about restoring old chairs."] },
  "en-b1-0781": {
    add: [
      "I forgot my password and had to reset it.",
      "Never write your password on a note.",
    ],
  },
  "en-b1-0782": { add: ["Keep the list up to date as you go."] },
  "en-b1-0783": { add: ["The storm cut the power to the village."] },
  "en-b1-0784": { add: ["You need to install the app first."] },
  "en-b1-0785": { add: ["The server was down all morning."] },
  "en-b1-0786": { add: ["The remote control is under the sofa."] },
  "en-b1-0787": { add: ["We spoke to my brother on the webcam."] },
  "en-b1-0788": { add: ["Upload the photos before you close the page."] },
  "en-b1-0789": { add: ["The diagram shows how the parts fit together."] },
  "en-b1-0790": { add: ["The equipment is checked before every climb."] },
  "en-b1-0791": {
    replace: "Her approach to the problem was careful and scientific.",
    add: ["There is no scientific evidence for that claim."]
  },
  "en-b1-0792": { add: ["The samples were sent to the lab on Monday."] },
  "en-b1-0793": { add: ["Book in advance if you want a seat by the window."] },
  "en-b1-0794": { add: ["The expedition lasted three months in total."] },
  "en-b1-0795": {
    replace: "I will update the schedule as soon as the dates are confirmed.",
    add: ["I will update the list tomorrow morning."]
  },
  "en-b1-0796": { add: ["Her technique improved after a few lessons."] },
  "en-b1-0797": { add: ["I searched everywhere for the receipt."] },
  "en-b1-0798": {
    add: [
      "Her research looks at sleep in teenagers.",
      "We did some research before buying the car.",
    ],
  },
  "en-b1-0799": {
    replace: "Please photocopy the contract and bring one copy to the meeting.",
    add: ["Photocopy the form and keep the original."]
  },
  "en-b1-0800": {
    add: [
      "The bulb in the hall has gone again.",
      "Buy a brighter bulb for the kitchen.",
    ],
  },
  "en-b1-0801": {
    replace: "The laboratory is on the second floor.",
    add: ["Samples are tested in the laboratory before they are sold."],
  },
  "en-b1-0802": { add: ["The invention changed how people washed their clothes."] },
  "en-b1-0803": {
    add: [
      "He invented a tool for opening jars.",
      "Nobody knows who invented the wheel.",
    ],
  },
  "en-b1-0804": { add: ["We replaced the hardware but kept the case."] },
  "en-b1-0805": { add: ["The disk is full, so nothing will save."] },
  "en-b1-0806": { add: ["He acted quickly and called an ambulance."] },
  "en-b1-0807": {
    replace: "They plan to rebuild the wall after the flood.",
    add: ["It will take a year to rebuild the station."],
  },
  "en-b1-0808": { add: ["The two boys fought over a toy."] },
  "en-b1-0809": { add: ["She shook the bottle before opening it."] },
  "en-b1-0810": { add: ["Someone knocked at the door just after midnight."] },
  "en-b1-0811": {
    add: [
      "I arranged to meet her after work.",
      "She arranged the flowers in a tall vase.",
    ],
  },
  "en-b1-0812": {
    add: [
      "The cat escaped through the open window.",
      "Two prisoners escaped from the van.",
    ],
  },
  "en-b1-0813": { add: ["He spilled coffee on the keyboard."] },
  "en-b1-0814": {
    add: [
      "He lost control of the bike on the hill.",
      "The app lets you control the heating from your phone.",
    ],
  },
  "en-b1-0815": { add: ["Hang your coat behind the door."] },
  "en-b1-0816": {
    add: [
      "They raised the price by ten percent.",
      "She raised her hand to ask a question.",
    ],
  },
  "en-b1-0817": {
    add: [
      "The parcel was delivered to the wrong house.",
      "They deliver fresh bread every morning.",
    ],
  },
  "en-b1-0818": { add: ["The band performed for two hours without a break."] },
  "en-b1-0819": { add: ["Her performance was the best of the evening."] },
  "en-b1-0820": { add: ["The performer asked for a volunteer from the audience."] },
  "en-b1-0821": {
    add: [
      "The factory produces parts for bicycles.",
      "This region produces excellent wine.",
    ],
  },
  "en-b1-0822": { add: ["The product was recalled because of a fault."] },
  "en-b1-0823": { add: ["The ball bounced off the wall."] },
  "en-b1-0824": {
    add: [
      "They will dig a hole for the new tree.",
      "The dog was digging in the flower bed.",
    ],
  },
  "en-b1-0825": { add: ["I slipped on the wet steps."] },
  "en-b1-0826": {
    add: [
      "We replaced the old boiler last winter.",
      "She replaced the broken glass with a plastic one.",
    ],
  },
  "en-b1-0827": { add: ["The handle has a rubber grip so it does not slip."] },
  "en-b1-0828": {
    add: [
      "She organized the whole trip herself.",
      "I need to organize my papers before Friday.",
    ],
  },
  "en-b1-0829": { add: ["The organization helps families find housing."] },
  "en-b1-0830": { add: ["Fold the letter in three and put it in the envelope."] },
  "en-b1-0831": {
    add: [
      "Wrap the glasses in newspaper before you pack them.",
      "She wrapped the present in blue paper.",
    ],
  },
  "en-b1-0832": { add: ["Everyone clapped when she finished singing."] },
  "en-b1-0833": { add: ["You need to register before you can comment."] },
  "en-b1-0834": {
    add: [
      "Do not throw away the receipt.",
      "He threw away the old magazines.",
    ],
  },
  "en-b1-0835": { add: ["Press the red button twice."] },
  "en-b1-0836": {
    add: [
      "The storm damaged the roof of the school.",
      "Smoking damages your lungs.",
    ],
  },
  "en-b1-0837": {
    replace: "Put down the bags and rest for a minute.",
    add: ["He put down the phone and went back to work."],
  },
  "en-b1-0838": { add: ["Look up the word if you are unsure."] },
  "en-b1-0839": { add: ["The workers went on strike for two weeks."] },
  "en-b1-0840": {
    add: [
      "They rescued two swimmers from the current.",
      "The rescue took four hours.",
    ],
  },
  "en-b1-0841": { add: ["Prices rose sharply in the spring."] },
  "en-b1-0842": { add: ["The sun sets earlier every day in autumn."] },
  "en-b1-0843": { add: ["The film starts at eight."] },
  "en-b1-0844": { add: ["I finished the report at midnight."] },
  "en-b1-0845": {
    add: [
      "Put away your books before dinner.",
      "He put away the tools in the shed.",
    ],
  },
  "en-b1-0846": { add: ["I transferred the money last night."] },
  "en-b1-0847": {
    add: [
      "Cost was a secondary concern for her.",
      "The secondary school is a ten minute walk away.",
    ],
  },
  "en-b1-0848": { add: ["I will have the usual, please."] },
  "en-b1-0849": {
    replace: "The city holds a cultural festival every September in the old square.",
    add: ["The city has a rich cultural life."]
  },
  "en-b1-0850": {
    replace: "The books were dusty after twenty years in the attic.",
    add: ["The road was dusty after weeks without rain."]
  },
  "en-b1-0851": {
    replace: "He wore a stylish black coat to the interview.",
    add: ["He bought a stylish coat that suits him well."]
  },
  "en-b1-0852": { add: ["Smoking is forbidden inside the building."] },
  "en-b1-0853": {
    replace: "Places on the course are limited to twenty.",
    add: ["The view was limited by the tall trees."],
  },
  "en-b1-0854": { add: ["Her shoes were shiny after she polished them."] },
  "en-b1-0855": {
    replace: "We found an inexpensive hotel within walking distance of the beach.",
    add: ["We found an inexpensive hotel near the station."]
  },
  "en-b1-0856": {
    replace: "Two of my answers were incorrect, so I lost valuable points.",
    add: ["Two of the answers on the form were incorrect."]
  },
  "en-b1-0857": { add: ["The visit was unexpected, so the house was untidy."] },
  "en-b1-0858": { add: ["Eating late every night is unhealthy."] },
  "en-b1-0859": {
    replace: "Do not waste the whole meeting on unimportant details.",
    add: ["The colour is unimportant; the size is what matters."]
  },
  "en-b1-0860": { add: ["The name of the winner is still unknown."] },
  "en-b1-0861": { add: ["It is unlikely that the shop will reopen this year."] },
  "en-b1-0862": {
    replace: "Half of the questions on the form are unnecessary.",
    add: ["That extra meeting was completely unnecessary."]
  },
  "en-b1-0863": { add: ["The talk was uninteresting and most people left early."] },
  "en-b1-0864": {
    add: [
      "There was an unpleasant smell in the hallway.",
      "It was an unpleasant surprise to find the door open.",
    ],
  },
  "en-b1-0865": { add: ["His desk is always messy but he knows where everything is."] },
  "en-b1-0866": { add: ["We had a marvelous evening at the concert."] },
  "en-b1-0867": { add: ["This film is not suitable for young children."] },
  "en-b1-0868": { add: ["The walk was enjoyable even in the rain."] },
  "en-b1-0869": { add: ["The price seems reasonable for that size of flat."] },
  "en-b1-0870": { add: ["The view from the top was unbelievable."] },
  "en-b1-0871": { add: ["The trip was unforgettable for everyone in the group."] },
  "en-b1-0872": { add: ["Arriving ten minutes late is acceptable, but not an hour."] },
  "en-b1-0873": { add: ["The seats were uncomfortable, so we stood for the second half."] },
  "en-b1-0874": { add: ["She told an incredible story about the storm."] },
  "en-b1-0875": { add: ["We were prepared for rain, but the sun shone all day."] },
  "en-b1-0876": {
    replace: "The general ordered his troops to withdraw before dawn.",
    add: ["The general opinion was that the plan would work."]
  },
  "en-b1-0877": {
    replace: "This shop sells used books at about half the normal price.",
    add: ["This bike is used, but the brakes are new."]
  },
  "en-b1-0878": { add: ["The map is out of date, so the new road is missing."] },
  "en-b1-0879": { add: ["The lift is out of order until Thursday."] },
  "en-b1-0880": { add: ["I bought a second-hand desk for the study."] },
  "en-b1-0881": { add: ["An elderly woman asked me to help with her bags."] },
  "en-b1-0882": { add: ["He keeps his personal papers in a locked drawer."] },
  "en-b1-0883": { add: ["The result was disappointing after so much practice."] },
  "en-b1-0884": {
    replace: "The drive through the storm was genuinely frightening for the children.",
    add: ["It was frightening to drive in the fog."]
  },
  "en-b1-0885": {
    replace: "Two quiet weeks by the sea would be relaxing after a term like this.",
    add: ["A hot bath is the most relaxing part of my day."]
  },
  "en-b1-0886": { add: ["The burning smell came from the toaster."] },
  "en-b1-0887": { add: ["The new job is challenging but interesting."] },
  "en-b1-0888": { add: ["The kitchen bin smelled disgusting."] },
  "en-b1-0889": {
    replace: "It was an embarrassing mistake and I apologised straight away.",
    add: ["It was embarrassing to forget his name twice."]
  },
  "en-b1-0890": { add: ["It was surprising how quickly the children settled in."] },
  "en-b1-0891": { add: ["The signs at the station are confusing."] },
  "en-b1-0892": { add: ["It is annoying when the bus does not come."] },
  "en-b1-0893": { add: ["The state of the changing rooms was shocking."] },
  "en-b1-0894": {
    replace: "The speech was short and amusing, which nobody in the hall expected.",
    add: ["He told an amusing story about his first day at work."]
  },
  "en-b1-0895": { add: ["The journey is tiring, so I sleep on the train."] },
  "en-b1-0896": { add: ["It seems unfair that she has to work every weekend."] },
  "en-b1-0897": { add: ["The map was useless without a compass."] },
  "en-b1-0898": { add: ["The soup was good, but it needed more salt."] },
  "en-b1-0899": { add: ["It is rare to see snow here in November."] },
  "en-b1-0900": { add: ["Her face looked familiar but I could not place her."] },
  "en-b1-0901": { add: ["It is not necessary to book a table on a Monday."] },
  "en-b1-0902": { add: ["There is a huge difference between the two offers."] },
  "en-b1-0903": { add: ["Keep the receipts separate from the invoices."] },
  "en-b1-0904": { add: ["Cut the cake into eight equal pieces."] },
  "en-b1-0905": {
    replace: "The keys were hidden under the mat.",
    add: ["There is a hidden cost to that cheap flight."],
  },
  "en-b1-0906": { add: ["She hid the presents in the wardrobe."] },
  "en-b1-0907": {
    replace: "The children built a snowman in the backyard after lunch.",
    add: ["The children play in the backyard after school."]
  },
  "en-b1-0908": { add: ["The letters were in the top drawer of the chest of drawers."] },
  "en-b1-0909": { add: ["The office is on the first floor, above the shop."] },
  "en-b1-0910": { add: ["The kitchen is on the ground floor at the back."] },
  "en-b1-0911": { add: ["Our next-door neighbour has a very loud dog."] },
  "en-b1-0912": { add: ["We had breakfast on the balcony every morning."] },
  "en-b1-0913": { add: ["There is nothing in the fridge, so we must shop."] },
  "en-b1-0914": { add: ["We share the housework on Saturdays."] },
  "en-b1-0915": { add: ["The pipe under the sink is leaking."] },
  "en-b1-0916": {
    replace: "The heater in the bedroom makes a strange noise at night.",
    add: ["The heater in the bathroom takes a while to warm up."]
  },
  "en-b1-0917": { add: ["The central heating comes on at six."] },
  "en-b1-0918": { add: ["There is a small rug beside the bed."] },
  "en-b1-0919": { add: ["I do the ironing while I listen to the radio."] },
  "en-b1-0920": { add: ["The basket is full of clean washing."] },
  "en-b1-0921": {
    add: [
      "The bell rang twice and then stopped.",
      "Press the bell beside the door.",
    ],
  },
  "en-b1-0922": { add: ["The bike pump is in the bag under the seat."] },
  "en-b1-0923": { add: ["He lit the candles with a lighter."] },
  "en-b1-0924": { add: ["The neighborhood is quiet after eight in the evening."] },
  "en-b1-0925": { add: ["He climbed the ladder to clear the leaves."] },
  "en-b1-0926": { add: ["She took a tissue from her bag and blew her nose."] },
  "en-b1-0927": {
    replace: "He knocked the vase off the table and it broke in three pieces.",
    add: ["The vase broke when it fell off the shelf."]
  },
  "en-b1-0928": { add: ["The fountain in the square runs all summer."] },
  "en-b1-0929": { add: ["The plates are in the cupboard above the sink."] },
  "en-b1-0930": { add: ["The drugstore on the corner stays open until ten."] },
  "en-b1-0931": { add: ["The fire station is behind the post office."] },
  "en-b1-0932": { add: ["He has gone to the barbershop for a short cut."] },
  "en-b1-0933": {
    replace: "She has her hair cut at a salon near the station.",
    add: ["She has an appointment at the salon on Friday."]
  },
  "en-b1-0934": { add: ["The house was in a terrible state when we bought it."] },
  "en-b1-0935": { add: ["We bought fruit from a stall in the market."] },
  "en-b1-0936": { add: ["The site of the new school is behind the church."] },
  "en-b1-0937": { add: ["They rented a cottage by the sea for a week."] },
  "en-b1-0938": {
    replace: "We slept in a wooden hut halfway up the mountain.",
    add: ["The beach hut has room for two chairs and a table."]
  },
  "en-b1-0939": { add: ["She works in a small studio at the top of the house."] },
  "en-b1-0940": { add: ["The clock tower can be seen from the whole town."] },
  "en-b1-0941": {
    replace: "The palace opens to visitors for two months every summer.",
    add: ["The palace is open to visitors in the summer."]
  },
  "en-b1-0942": {
    replace: "She put the cup back on the saucer without saying a word.",
    add: ["He put the cup back on the saucer."]
  },
  "en-b1-0943": { add: ["Mind the step by the front door."] },
  "en-b1-0944": { add: ["The light switch is behind the door."] },
  "en-b1-0945": { add: ["We ate by candle light when the power failed."] },
  "en-b1-0946": { add: ["He put a cushion behind his back."] },
  "en-b1-0947": { add: ["There is bread in the freezer if you need it."] },
  "en-b1-0948": { add: ["The bathtub takes ten minutes to fill."] },
  "en-b1-0949": { add: ["We put the tent up in the dark."] },
  "en-b1-0950": { add: ["We are out of toothpaste, so add it to the list."] },
  "en-b1-0951": {
    replace: "One sandal came off in the mud near the river bank.",
    add: ["One sandal came off in the sand."]
  },
  "en-b1-0952": { add: ["The hair dryer stopped working after five minutes."] },
  "en-b1-0953": {
    replace: "The oven needs cleaning before we use it again.",
    add: ["Put the bread in the oven for twenty minutes."]
  },
  "en-b1-0954": { add: ["The faucet in the kitchen drips all night."] },
  "en-b1-0955": { add: ["The dishwasher is full, so we will wash up by hand."] },
  "en-b1-0956": {
    replace: "Put the kettle on and we can talk about it properly.",
    add: ["Put the kettle on while I find the cups."]
  },
  "en-b1-0957": {
    add: [
      "My morning routine takes about half an hour.",
      "The routine changed when the children started school.",
    ],
  },
  "en-b1-0958": { add: ["The location of the hotel is perfect for the station."] },
  "en-b1-0959": { add: ["There is room for two more chairs at the table."] },
  "en-b1-0960": { add: ["The local shop closes at eight."] },
  "en-b1-0961": {
    add: [
      "This region is famous for its cheese.",
      "Unemployment in the region has fallen.",
    ],
  },
  "en-b1-0962": { add: ["The flat is in a modern unit near the river."] },
  "en-b1-0963": { add: ["The travel section of the paper is on page twelve."] },
  "en-b1-0964": {
    replace: "Houses in this district cost twice what they did five years ago.",
    add: ["The old district is full of narrow streets."]
  },
  "en-b1-0965": { add: ["The company has its base in the north."] },
  "en-b1-0966": { add: ["We walked in the wrong direction for twenty minutes."] },
  "en-b1-0967": {
    replace: "The central station is a ten minute walk away.",
    add: ["The flat is central, so we walk everywhere."],
  },
  "en-b1-0968": { add: ["He took a step backward when the dog barked."] },
  "en-b1-0969": { add: ["The train goes directly to the airport."] },
  "en-b1-0970": {
    replace: "The furthest village is a three-hour walk from the nearest road.",
    add: ["The furthest village is two hours from here."]
  },
  "en-b1-0971": { add: ["There is a nearby bakery that opens at six."] },
  "en-b1-0972": { add: ["Prices went down after the sale started."] },
  "en-b1-0973": { add: ["Rents have gone up again this year."] },
  "en-b1-0974": {
    replace: "Is there a direct train to the coast?",
    add: ["She gave me direct instructions and I followed them."],
  },
  "en-b1-0975": {
    replace: "There is an outdoor pool behind the hotel.",
    add: ["The outdoor market is only on Saturdays."],
  },
  "en-b1-0976": { add: ["The children play outdoors until it gets dark."] },
  "en-b1-0977": { add: ["We stayed indoors because of the heat."] },
  "en-b1-0978": { add: ["Sit beside me so we can talk."] },
  "en-b1-0979": { add: ["He leaned forward to hear better."] },
  "en-b1-0980": {
    add: [
      "She walked toward the station without looking back.",
      "The money will go toward a new roof.",
    ],
  },
  "en-b1-0981": { add: ["The cat was hiding underneath the table."] },
  "en-b1-0982": { add: ["A van was parked in front of the gate."] },
  "en-b1-0983": { add: ["There is a village about five kilometres ahead."] },
  "en-b1-0984": {
    replace: "The southern part of the country is much warmer in winter.",
    add: ["The southern part of the island is quieter."]
  },
  "en-b1-0985": { add: ["We drove southwest for two hours."] },
  "en-b1-0986": { add: ["The wind is coming from the southeast."] },
  "en-b1-0987": { add: ["The northwest coast gets a lot of rain."] },
  "en-b1-0988": { add: ["The northeast of the country is very flat."] },
  "en-b1-0989": { add: ["The eastern border is closed at night."] },
  "en-b1-0990": { add: ["The northern lakes are beautiful in autumn."] },
  "en-b1-0991": { add: ["The western road is longer but faster."] },
  "en-b1-0992": { add: ["He told a joke that nobody understood."] },
  "en-b1-0993": { add: ["Remember to lock the door when you leave."] },
  "en-b1-0994": {
    add: [
      "The new road will create hundreds of jobs.",
      "She created a folder for every year.",
    ],
  },
  "en-b1-0995": { add: ["The dishes are in the sink, waiting to be washed."] },
  "en-b1-0996": {
    replace: "Keep in touch with the friends you made on the course.",
    add: ["Do not touch the paint until it is dry."]
  },
  "en-b1-0997": { add: ["You can use my phone if yours is dead."] },
  "en-b1-0998": { add: ["The path leads down to the beach."] },
  "en-b1-0999": { add: ["We continued along the coast road."] },
  "en-b1-1000": {
    add: [
      "I owe you twenty pounds from last week.",
      "She owes her success to her parents.",
    ],
  },
  "en-b1-1001": { add: ["We reached the village just before dark."] },
  "en-b1-1002": {
    replace: "Divide the bill between the four of us, please.",
    add: ["Divide the class into four groups."]
  },
  "en-b1-1003": {
    add: [
      "This job requires a driving licence.",
      "The repair requires two days without the car.",
    ],
  },
  "en-b1-1004": {
    add: [
      "The box contains old photographs.",
      "This drink contains no sugar.",
    ],
  },
  "en-b1-1005": { add: ["The toast burned because I forgot it."] },
  "en-b1-1006": { add: ["After all that work, she deserves a break."] },
  "en-b1-1007": { add: ["That shop no longer exists."] },
  "en-b1-1008": { add: ["A light appeared at the end of the road."] },
  "en-b1-1009": {
    add: [
      "Regular exercise can prevent back pain.",
      "The barrier prevents cars from parking here.",
    ],
  },
  "en-b1-1010": {
    add: [
      "They discovered a hole in the roof.",
      "She discovered she was allergic to nuts.",
    ],
  },
  "en-b1-1011": {
    add: [
      "I bet he arrives before nine.",
      "He lost a small bet with his brother.",
    ],
  },
  "en-b1-1012": { add: ["They cancelled the flight because of the storm."] },
  "en-b1-1013": { add: ["She gained confidence after the first week."] },
  "en-b1-1014": { add: ["Sign here and print your name below."] },
  "en-b1-1015": { add: ["I dropped the glass and it broke."] },
  "en-b1-1016": { add: ["The sun can shine all day in June."] },
  "en-b1-1017": { add: ["Trees surround the house on three sides."] },
  "en-b1-1018": { add: ["She succeeded because she never stopped trying."] },
  "en-b1-1019": { add: ["The concert was a great success."] },
  "en-b1-1020": { add: ["He has a successful business in the north."] },
  "en-b1-1021": { add: ["Keep the original receipt in a safe place."] },
  "en-b1-1022": { add: ["Tell me the exact time you left."] },
  "en-b1-1023": { add: ["The room was tiny but very clean."] },
  "en-b1-1024": { add: ["It is common to wait a week for an answer."] },
  "en-b1-1025": { add: ["You need a proper meal, not just a sandwich."] },
  "en-b1-1026": { add: ["The air here is pure and clear."] },
  "en-b1-1027": { add: ["The whole class went silent when the head walked in."] },
  "en-b1-1028": { add: ["These are elementary mistakes that anyone can fix."] },
  "en-b1-1029": { add: ["She joined the intermediate class in January."] },
  "en-b1-1030": {
    add: [
      "He knows basic Spanish but nothing more.",
      "The flat has only the basic furniture.",
    ],
  },
  "en-b1-1031": {
    replace: "Their flat is on the upper floor of a very old building.",
    add: ["The upper shelves are too high for me."]
  },
  "en-b1-1032": { add: ["The road is smooth all the way to the coast."] },
  "en-b1-1033": { add: ["I would like a plain omelette, please."] },
  "en-b1-1034": { add: ["The track is rough after the winter."] },
  "en-b1-1035": { add: ["Wear a thick coat because it is very cold."] },
  "en-b1-1036": { add: ["She found a permanent job in September."] },
  "en-b1-1037": { add: ["It looked like an ordinary Tuesday morning."] },
  "en-b1-1038": { add: ["Be careful, the knife is very sharp."] },
  "en-b1-1039": { add: ["The film was dull, so we left early."] },
  "en-b1-1040": { add: ["We had a terrific time at the wedding."] },
  "en-b1-1041": { add: ["The roof needs urgent repairs."] },
  "en-b1-1042": { add: ["Have you got a spare pen?"] },
  "en-b1-1043": { add: ["This is a private road, so there is no through traffic."] },
  "en-b1-1044": { add: ["Leave the last line blank."] },
  "en-b1-1045": { add: ["The previous tenant left the keys with the neighbour."] },
  "en-b1-1046": { add: ["They live in an enormous house near the park."] },
  "en-b1-1047": {
    add: [
      "She sent a brief message to say she was late.",
      "The meeting was brief and to the point.",
    ],
  },
  "en-b1-1048": { add: ["The floor was sticky after the party."] },
  "en-b1-1049": {
    replace: "The cafe was cozy, so we stayed for a second coffee.",
    add: ["The cafe is cozy on a cold day."]
  },
  "en-b1-1050": {
    replace: "The view from the top of the hill was absolutely spectacular.",
    add: ["The view from the hill is spectacular at sunset."]
  },
  "en-b1-1051": { add: ["The old church is magnificent inside."] },
  "en-b1-1052": { add: ["It is natural to feel nervous before an exam."] },
  "en-b1-1053": { add: ["This ring is valuable, so keep it in a safe."] },
  "en-b1-1054": { add: ["The new heating system is much more efficient."] },
  "en-b1-1055": { add: ["Whose coat is this on the chair?"] },
  "en-b1-1056": { add: ["The two leaders met in a historic building."] },
  "en-b1-1057": { add: ["She writes historical novels about the coast."] },
  "en-b1-1058": { add: ["My initial reaction was to say no."] },
  "en-b1-1059": { add: ["The final decision is yours."] },
  "en-b1-1060": { add: ["It is difficult to park near the market."] },
  "en-b1-1061": { add: ["His handwriting is small and neat."] },
  "en-b1-1062": { add: ["He had a nasty fall on the stairs."] },
  "en-b1-1063": {
    replace: "The film was far too scary for my younger brother.",
    add: ["Driving at night on that road is scary."]
  },
  "en-b1-1064": {
    replace: "It was a typical Monday: three meetings before lunch.",
    add: ["It is typical of him to arrive without calling."]
  },
  "en-b1-1065": { add: ["They went to a fancy restaurant for her birthday."] },
  "en-b1-1066": { add: ["Moving house is a stressful time."] },
  "en-b1-1067": { add: ["It was obvious that she had been crying."] },
  "en-b1-1068": { add: ["They serve traditional food from the region."] },
  "en-b1-1069": { add: ["Try not to focus only on the negative side."] },
  "en-b1-1070": { add: ["The feedback from parents was very positive."] },
  "en-b1-1071": { add: ["There are frequent buses into town."] },
  "en-b1-1072": { add: ["She has an extraordinary memory for names."] },
  "en-b1-1073": {
    replace: "Her former colleague now runs a small hotel in Lisbon.",
    add: ["Her former colleague now works in Berlin."]
  },
  "en-b1-1074": {
    replace: "The company is a giant in the mobile phone market.",
    add: ["A giant poster covered the whole wall."]
  },
  "en-b1-1075": { add: ["The instructions are complicated, so read them twice."] },
  "en-b1-1076": { add: ["The damaged books were removed from the shelf."] },
  "en-b1-1077": { add: ["Living near the station has one big advantage."] },
  "en-b1-1078": { add: ["The only disadvantage is the noise from the road."] },
  "en-b1-1079": { add: ["It is your duty to check the figures."] },
  "en-b1-1080": { add: ["The photo is in a wooden frame."] },
  "en-b1-1081": {
    add: [
      "Could you do me a favor and post this?",
      "She asked a favor of her neighbour.",
    ],
  },
  "en-b1-1082": {
    add: [
      "He has the ability to explain difficult ideas.",
      "Her ability to stay calm helps in a crisis.",
    ],
  },
  "en-b1-1083": { add: ["Do not put the cup near the edge of the table."] },
  "en-b1-1084": { add: ["Our aim is to finish by Friday."] },
  "en-b1-1085": { add: ["The purpose of the meeting is to agree a budget."] },
  "en-b1-1086": { add: ["The gate is made of iron."] },
  "en-b1-1087": { add: ["The fire alarm went off during the exam."] },
  "en-b1-1088": {
    replace: "The flag was lowered at sunset on the last day of term.",
    add: ["A flag hung from the window on the holiday."]
  },
  "en-b1-1089": { add: ["He has a good sense of direction."] },
  "en-b1-1090": { add: ["She plays an important role in the team."] },
  "en-b1-1091": { add: ["Taking the train is the cheapest option."] },
  "en-b1-1092": {
    add: [
      "The shop has a wide variety of bread.",
      "There is a variety of reasons for the delay.",
    ],
  },
  "en-b1-1093": { add: ["Put your stuff in the cupboard by the door."] },
  "en-b1-1094": { add: ["The bank needs your signature on this form."] },
  "en-b1-1095": { add: ["The journey home was a nightmare."] },
  "en-b1-1096": {
    add: [
      "It is a local custom to eat late in summer.",
      "The custom dates back hundreds of years.",
    ],
  },
  "en-b1-1097": {
    replace: "In the photograph you can see the sea in the background.",
    add: ["She comes from a working background."],
  },
  "en-b1-1098": { add: ["We received an inquiry about the flat."] },
  "en-b1-1099": { add: ["The money goes to a local charity."] },
  "en-b1-1100": {
    replace: "They built a monument to the soldiers who died in the village.",
    add: ["A monument stands where the old market was."]
  },
  "en-b1-1101": {
    replace: "My aunt collects antique furniture from markets in the countryside.",
    add: ["The antique clock belonged to her grandfather."]
  },
  "en-b1-1102": {
    add: [
      "This is a good opportunity to learn a new skill.",
      "He took the opportunity to apologize.",
    ],
  },
  "en-b1-1103": {
    replace: "His behavior at the meeting surprised everyone in the room.",
    add: ["His behavior at the table surprised everyone."]
  },
  "en-b1-1104": { add: ["The children invented a monster under the bed."] },
  "en-b1-1105": { add: ["We sat in the front row of the theatre."] },
  "en-b1-1106": { add: ["A second car is a luxury we cannot afford."] },
  "en-b1-1107": { add: ["The benefit of walking is that it costs nothing."] },
  "en-b1-1108": { add: ["The festival lasts three days in July."] },
  "en-b1-1109": { add: ["He left a tip on the table."] },
  "en-b1-1110": {
    add: [
      "This method of cooking keeps the meat soft.",
      "She has her own method for learning words.",
    ],
  },
  "en-b1-1111": { add: ["I hope to hear from you soon."] },
  "en-b1-1112": { add: ["You are welcome to stay for lunch."] },
  "en-b1-1113": { add: ["That is a poor excuse for missing the meeting."] },
  "en-b1-1114": { add: ["We finally met face to face after months of email."] },
  "en-b1-1115": { add: ["Get in touch if you need anything."] },
  "en-b1-1116": {
    replace: "He sent a warm greeting to everyone who had helped him.",
    add: ["He sent a short greeting at New Year."]
  },
  "en-b1-1117": {
    add: [
      "They had an argument about the bill.",
      "Her argument was clear and well organized.",
    ],
  },
  "en-b1-1118": { add: ["The office still sends documents by fax."] },
  "en-b1-1119": { add: ["The link in the email does not work."] },
  "en-b1-1120": { add: ["I sent the email on Monday and I am still waiting for a reply."] },
  "en-b1-1121": {
    add: [
      "Good communication saves everyone time.",
      "There has been no communication between the two sides.",
    ],
  },
  "en-b1-1122": {
    add: [
      "He broke his promise to call.",
      "She made a promise and kept it.",
    ],
  },
  "en-b1-1123": { add: ["The report is due on the fifteenth."] },
  "en-b1-1124": { add: ["They announced the result on Friday."] },
  "en-b1-1125": { add: ["He made a helpful comment about my draft."] },
  "en-b1-1126": { add: ["There is a growing demand for smaller flats."] },
  "en-b1-1127": {
    add: [
      "We communicate mostly by message.",
      "He finds it hard to communicate with his father.",
    ],
  },
  "en-b1-1128": { add: ["They argue about money almost every week."] },
  "en-b1-1129": { add: ["I would advise you to book early."] },
  "en-b1-1130": {
    add: [
      "Her mother accompanied her to the hospital.",
      "The salad is accompanied by fresh bread.",
    ],
  },
  "en-b1-1131": {
    replace: "Dial the number again if nobody answers the first time.",
    add: ["He dialed the number twice before it answered."]
  },
  "en-b1-1132": {
    add: [
      "Let me introduce you to my colleague.",
      "The company introduced a new system in May.",
    ],
  },
  "en-b1-1133": {
    add: [
      "She mentioned the meeting but not the date.",
      "Do not mention the surprise to him.",
    ],
  },
  "en-b1-1134": { add: ["Please inform the office if you change your address."] },
  "en-b1-1135": { add: ["He offered a short apology and left."] },
  "en-b1-1136": { add: ["I disagree with the second point."] },
  "en-b1-1137": { add: ["We exchanged phone numbers at the end of the course."] },
  "en-b1-1138": {
    replace: "Do not hang up before I finish.",
    add: ["Please hang up and try the number again."],
  },
  "en-b1-1139": { add: ["Two hundred people attended the lecture."] },
  "en-b1-1140": {
    add: [
      "Sign up at the desk if you want to join.",
      "He signed up for an evening class in September.",
    ],
  },
  "en-b1-1141": {
    add: [
      "She apologized for arriving so late.",
      "I must apologize for the noise.",
    ],
  },
  "en-b1-1142": { add: ["His speech at the wedding was short and funny."] },
  "en-b1-1143": { add: ["Connect the printer to the laptop with this cable."] },
  "en-b1-1144": { add: ["She greeted every guest at the door."] },
  "en-b1-1145": { add: ["The internet connection is slow upstairs."] },
  "en-b1-1146": {
    replace: "In this country religion still shapes the way people vote.",
    add: ["Religion plays a small part in his daily life."]
  },
  "en-b1-1147": { add: ["She insisted on paying for the meal."] },
  "en-b1-1148": { add: ["He handled the complaint calmly."] },
  "en-b1-1149": {
    add: [
      "Attach the receipt to the form.",
      "I have attached the file to this email.",
    ],
  },
  "en-b1-1150": { add: ["He paused before answering the question."] },
  "en-b1-1151": {
    add: [
      "Several guests complained about the noise.",
      "He complained that the room was too cold.",
    ],
  },
  "en-b1-1152": { add: ["The hotel answered my complaint within a day."] },
  "en-b1-1153": { add: ["Sales decreased by ten percent last year."] },
  "en-b1-1154": {
    add: [
      "The number of visitors has increased again.",
      "They increased the price without warning.",
    ],
  },
  "en-b1-1155": { add: ["The dog buried the bone under the tree."] },
  "en-b1-1156": { add: ["We reduced the number of meetings to one a month."] },
  "en-b1-1157": { add: ["They postponed the match until the following week."] },
  "en-b1-1158": {
    add: [
      "A dog might bite if it feels frightened.",
      "She took a bite of the apple.",
    ],
  },
  "en-b1-1159": {
    add: [
      "I revised all week before the exam.",
      "The author revised the final chapter twice.",
    ],
  },
  "en-b1-1160": {
    add: [
      "Compare the two offers before you decide.",
      "Compared with last year, prices are lower.",
    ],
  },
  "en-b1-1161": { add: ["The company developed a new app for schools."] },
  "en-b1-1162": {
    add: [
      "He could not prove that he had paid.",
      "The test proved that the water was safe.",
    ],
  },
  "en-b1-1163": {
    add: [
      "Sorry to interrupt, but the taxi is here.",
      "The phone interrupted our conversation twice.",
    ],
  },
  "en-b1-1164": {
    add: [
      "The plan seems reasonable to me.",
      "She seemed tired after the journey.",
    ],
  },
  "en-b1-1165": { add: ["Nobody can predict the weather more than a week ahead."] },
  "en-b1-1166": {
    add: [
      "We are considering moving to a smaller flat.",
      "Please consider the offer carefully.",
    ],
  },
  "en-b1-1167": {
    add: [
      "My keys have disappeared again.",
      "The fog disappeared by mid morning.",
    ],
  },
  "en-b1-1168": {
    add: [
      "Imagine living without a phone for a week.",
      "I cannot imagine why she left.",
    ],
  },
  "en-b1-1169": {
    add: [
      "The museum allows photography without a flash.",
      "Smoking is not allowed here.",
    ],
  },
  "en-b1-1170": { add: ["Parking is not permitted on this street."] },
  "en-b1-1171": {
    add: [
      "The boat floated slowly down the river.",
      "A leaf floated on the water.",
    ],
  },
  "en-b1-1172": {
    add: [
      "She managed to finish the report by noon.",
      "He manages a team of eight people.",
    ],
  },
  "en-b1-1173": {
    add: [
      "Wear a hat to protect your head from the sun.",
      "The wall protects the garden from the wind.",
    ],
  },
  "en-b1-1174": {
    add: [
      "We left early to avoid the traffic.",
      "Try to avoid walking alone at night.",
    ],
  },
  "en-b1-1175": {
    add: [
      "Please confirm your booking by email.",
      "He confirmed that the meeting was on Friday.",
    ],
  },
  "en-b1-1176": { add: ["The paintings are on display until June."] },
  "en-b1-1177": {
    add: [
      "Students have access to the library until ten.",
      "You need a code to access the car park.",
    ],
  },
  "en-b1-1178": { add: ["You ought to see a doctor about that cough."] },
  "en-b1-1179": {
    add: [
      "The job involves a lot of travel.",
      "The project involved three teams.",
    ],
  },
  "en-b1-1180": { add: ["The owner of the shop lives above it."] },
  "en-b1-1181": {
    add: [
      "She was promoted to manager in April.",
      "The campaign promotes local food.",
    ],
  },
  "en-b1-1182": {
    add: [
      "The meal consists of soup, bread and cheese.",
      "Their diet consists mainly of rice and vegetables.",
    ],
  },
  "en-b1-1183": { add: ["Delete the old files before you save the new ones."] },
  "en-b1-1184": {
    add: [
      "He removed his shoes before going in.",
      "Please remove the sticker from the glass.",
    ],
  },
  "en-b1-1185": { add: ["Daily life in the village has changed little."] },
  "en-b1-1186": { add: ["She babysits for us on Friday evenings."] },
  "en-b1-1187": { add: ["Our babysitter is a student from the next street."] },
  "en-b1-1188": {
    replace: "The death of her father changed everything for the whole family.",
    add: ["His death was announced on the local news."]
  },
  "en-b1-1189": { add: ["They married in a small church in June."] },
  "en-b1-1190": { add: ["Madam, your table is ready."] },
  "en-b1-1191": {
    replace: "Excuse me, ma'am, you left your bag behind.",
    add: ["Yes, ma'am, I will pass on your message."],
  },
  "en-b1-1192": {
    replace: "He has always been a lover of classical music.",
    add: ["They became lovers during the summer they spent in Rome."],
  },
  "en-b1-1193": {
    replace: "The teenage boys spent the whole afternoon at the swimming pool.",
    add: ["My teenage son never tidies his room."]
  },
  "en-b1-1194": { add: ["The form asks for your age and sex."] },
  "en-b1-1195": { add: ["Their friendship began at school and lasted fifty years."] },
  "en-b1-1196": { add: ["The event raised money for the hospital."] },
  "en-b1-1197": { add: ["She has a twin brother who lives in Canada."] },
  "en-b1-1198": { add: ["A relative is staying with us for the weekend."] },
  "en-b1-1199": { add: ["He spent his youth working on the family farm."] },
  "en-b1-1200": {
    replace: "The prince opened the new hospital.",
    add: ["She read a story about a prince and a talking horse."],
  },
  "en-b1-1201": { add: ["The princess waved from the balcony."] },
  "en-b1-1202": { add: ["She is pregnant with her second child."] },
  "en-b1-1203": { add: ["An old lady asked me to help her cross the road."] },
  "en-b1-1204": { add: ["Good morning, sir, how can I help you?"] },
  "en-b1-1205": {
    add: [
      "They celebrated their tenth anniversary in Rome.",
      "It is our anniversary next Tuesday.",
    ],
  },
  "en-b1-1206": {
    add: [
      "The wedding was in her parents' garden.",
      "We have two weddings to go to this summer.",
    ],
  },
  "en-b1-1207": { add: ["Their marriage lasted almost forty years."] },
  "en-b1-1208": { add: ["They spent their honeymoon in the mountains."] },
  "en-b1-1209": { add: ["The relation between the two countries has improved."] },
  "en-b1-1210": {
    add: [
      "The ceremony lasted about an hour.",
      "The prize ceremony is on Thursday.",
    ],
  },
  "en-b1-1211": { add: ["The whole family came to her graduation."] },
  "en-b1-1212": { add: ["There was a small celebration after the match."] },
  "en-b1-1213": {
    add: [
      "We watched the fireworks from the bridge.",
      "The fireworks started at nine and lasted half an hour.",
    ],
  },
  "en-b1-1214": {
    replace: "They met in Rome, which sounds more romantic than it was.",
    add: ["He planned a romantic dinner for her birthday."]
  },
  "en-b1-1215": {
    add: [
      "She has twenty years of experience in teaching.",
      "The trip was an experience I will not forget.",
    ],
  },
  "en-b1-1216": {
    add: [
      "They have a good working relationship.",
      "Our relationship changed after the move.",
    ],
  },
  "en-b1-1217": { add: ["We hang out at the cafe after class."] },
  "en-b1-1218": { add: ["My nephew starts school in September."] },
  "en-b1-1219": { add: ["My niece is staying with us for a week."] },
  "en-b1-1220": { add: ["They broke up just before the summer."] },
  "en-b1-1221": { add: ["She gave me a hug at the station."] },
  "en-b1-1222": { add: ["They fell in love on a train to Edinburgh."] },
  "en-b1-1223": {
    replace: "The bride arrived twenty minutes late and nobody minded at all.",
    add: ["The bride arrived ten minutes late."]
  },
  "en-b1-1224": { add: ["The groom thanked everyone for coming."] },
  "en-b1-1225": {
    replace: "Her parents went through a divorce when she was ten.",
    add: ["They got a divorce after twelve years."]
  },
  "en-b1-1226": {
    add: [
      "My generation grew up without smartphones.",
      "Three generations of the family have lived here.",
    ],
  },
  "en-b1-1227": { add: ["The quality of the food is excellent."] },
  "en-b1-1228": { add: ["The development of the new site took three years."] },
  "en-b1-1229": { add: ["The result of the test will come by post."] },
  "en-b1-1230": { add: ["Learning to drive was a real challenge."] },
  "en-b1-1231": { add: ["The main issue is the cost of parking."] },
  "en-b1-1232": {
    replace: "The whole thing is still a mystery to the local police.",
    add: ["It remains a mystery how the keys got into the garden."]
  },
  "en-b1-1233": { add: ["The shop has a wide range of boots."] },
  "en-b1-1234": { add: ["She changed her profile picture last week."] },
  "en-b1-1235": { add: ["There is a reward for anyone who finds the dog."] },
  "en-b1-1236": {
    add: [
      "This recipe needs four eggs.",
      "I followed the recipe but used less sugar.",
    ],
  },
  "en-b1-1237": { add: ["He was chewing gum during the whole interview."] },
  "en-b1-1238": {
    replace: "Most petrol stations here are self-service now.",
    add: ["The self-service checkout was quicker than the queue."]
  },
  "en-b1-1239": {
    replace: "This chili is too hot for me.",
    add: ["Add a little chili to the sauce."],
  },
  "en-b1-1240": { add: ["The soup was simple but tasty."] },
  "en-b1-1241": { add: ["The bread was still warm and delicious."] },
  "en-b1-1242": { add: ["Refreshments will be served after the talk."] },
  "en-b1-1243": { add: ["We had apple pie with cream."] },
  "en-b1-1244": { add: ["Heat the oil in a large pan."] },
  "en-b1-1245": { add: ["The frying pan is still on the stove."] },
  "en-b1-1246": { add: ["We bought popcorn before the film started."] },
  "en-b1-1247": {
    replace: "The peaches were sweet and juicy.",
    add: ["She cut into a juicy orange."],
  },
  "en-b1-1248": { add: ["The curry was too spicy for the children."] },
  "en-b1-1249": { add: ["Grill the fish for ten minutes on each side."] },
  "en-b1-1250": { add: ["Boil the potatoes for twenty minutes."] },
  "en-b1-1251": { add: ["Cinnamon is my favourite spice."] },
  "en-b1-1252": { add: ["Leave the soup in the pot to cool."] },
  "en-b1-1253": {
    add: [
      "She feeds the cats twice a day.",
      "We always feed the ducks at the pond.",
    ],
  },
  "en-b1-1254": { add: ["You need flour, butter and sugar for the cake."] },
  "en-b1-1255": {
    add: [
      "Stir the sauce until it thickens.",
      "He stirred his coffee slowly.",
    ],
  },
  "en-b1-1256": { add: ["The milk had turned sour."] },
  "en-b1-1257": {
    add: [
      "The coffee was too bitter without sugar.",
      "She felt bitter about losing the job.",
    ],
  },
  "en-b1-1258": { add: ["Roll the pastry out thinly."] },
  "en-b1-1259": { add: ["She has been a vegetarian for ten years."] },
  "en-b1-1260": { add: ["Fry the onions until they are golden."] },
  "en-b1-1261": {
    replace: "He bought a hot dog at the station.",
    add: ["The children wanted a hot dog each."],
  },
  "en-b1-1262": {
    replace: "She added pineapple to the fruit salad.",
    add: ["A whole pineapple is cheaper at the market."],
  },
  "en-b1-1263": {
    replace: "She cut a peach in half and gave me one of the pieces.",
    add: ["The peach was soft and sweet."]
  },
  "en-b1-1264": { add: ["There was coconut in the cake."] },
  "en-b1-1265": {
    add: [
      "Slice the cucumber thinly for the salad.",
      "A cucumber costs less at the market.",
    ],
  },
  "en-b1-1266": { add: ["She picked a strawberry from the plant."] },
  "en-b1-1267": { add: ["He put a few olives on the plate."] },
  "en-b1-1268": {
    replace: "This herb grows well in shade.",
    add: ["Add the chopped herb just before serving."],
  },
  "en-b1-1269": { add: ["Wash the lettuce under cold water."] },
  "en-b1-1270": {
    add: [
      "There are peas in the freezer.",
      "She added a handful of peas to the soup.",
    ],
  },
  "en-b1-1271": { add: ["Broccoli keeps its colour if you cook it briefly."] },
  "en-b1-1272": { add: ["We bought corn at the roadside stall."] },
  "en-b1-1273": {
    replace: "Spinach is good in a salad or cooked.",
    add: ["He added spinach to the soup."],
  },
  "en-b1-1274": {
    add: [
      "The cabbage was cheap in the winter market.",
      "She boiled the cabbage for five minutes.",
    ],
  },
  "en-b1-1275": {
    add: [
      "We had salmon with lemon for dinner.",
      "The salmon was fresh from the river.",
    ],
  },
  "en-b1-1276": {
    replace: "This pork needs longer in the oven.",
    add: ["She bought pork for the family meal."],
  },
  "en-b1-1277": {
    add: [
      "The lamb was soft and full of flavor.",
      "We had lamb with potatoes on Sunday.",
    ],
  },
  "en-b1-1278": { add: ["The shrimp were fried with garlic."] },
  "en-b1-1279": { add: ["We had beef and potatoes on Sunday."] },
  "en-b1-1280": { add: ["He cooked bacon and eggs for breakfast."] },
  "en-b1-1281": {
    replace: "He is allergic to peanuts.",
    add: ["A peanut fell out of the packet onto the floor."],
  },
  "en-b1-1282": { add: ["The sauce tastes of garlic."] },
  "en-b1-1283": {
    add: [
      "There is a jar of jam in the cupboard.",
      "She filled a jar with water.",
    ],
  },
  "en-b1-1284": {
    replace: "Do not eat raw eggs.",
    add: ["The fish was still raw in the middle."],
  },
  "en-b1-1285": {
    replace: "We had barbecued chicken with rice in the garden on Sunday.",
    add: ["We had barbecued chicken in the garden."]
  },
  "en-b1-1286": {
    replace: "Add the powder to a cup of warm water.",
    add: ["The powder is kept in a sealed tin."],
  },
  "en-b1-1287": {
    add: [
      "We had boiled eggs and toast.",
      "The boiled potatoes were already cold.",
    ],
  },
  "en-b1-1288": {
    replace: "The lake was frozen solid for most of January.",
    add: ["The peas are frozen, so they will keep."]
  },
  "en-b1-1289": { add: ["Water freezes at zero degrees."] },
  "en-b1-1290": { add: ["This tea has a strong flavor."] },
  "en-b1-1291": { add: ["Her diet includes a lot of vegetables."] },
  "en-b1-1292": {
    add: [
      "The main ingredient is olive oil.",
      "Check the ingredients before you buy it.",
    ],
  },
  "en-b1-1293": {
    add: [
      "She is reading a novel about the war.",
      "His first novel was published in 1998.",
    ],
  },
  "en-b1-1294": { add: ["I read the first chapter twice."] },
  "en-b1-1295": { add: ["They published the book in March."] },
  "en-b1-1296": { add: ["The publication of the report was delayed."] },
  "en-b1-1297": { add: ["He won a small amount on the lottery."] },
  "en-b1-1298": {
    replace: "He wrote a poem for his daughter's wedding last spring.",
    add: ["She wrote a poem for her sister's wedding."]
  },
  "en-b1-1299": { add: ["The poet read from her new collection."] },
  "en-b1-1300": { add: ["He reads poetry before going to sleep."] },
  "en-b1-1301": { add: ["The nightclub on the corner closed at three."] },
  "en-b1-1302": { add: ["The nightlife here is better in the summer."] },
  "en-b1-1303": { add: ["They met on holiday and had a short romance."] },
  "en-b1-1304": { add: ["We watched a documentary about the deep sea."] },
  "en-b1-1305": {
    add: [
      "The animation took four years to finish.",
      "Children love the animation in that film.",
    ],
  },
  "en-b1-1306": { add: ["She reads fiction rather than history."] },
  "en-b1-1307": { add: ["He appeared on a talk show to promote the book."] },
  "en-b1-1308": { add: ["My mother has watched the same soap opera for twenty years."] },
  "en-b1-1309": { add: ["He has read science fiction since he was a boy."] },
  "en-b1-1310": { add: ["They advertised the job in the local paper."] },
  "en-b1-1311": { add: ["The film was interrupted by too many commercials."] },
  "en-b1-1312": {
    add: [
      "We watched a film at home on Friday.",
      "The film was shot in the north.",
    ],
  },
  "en-b1-1313": { add: ["The filmmaker spent a year with the family."] },
  "en-b1-1314": { add: ["The cinema has three screens."] },
  "en-b1-1315": { add: ["The drama series is set in a hospital."] },
  "en-b1-1316": { add: ["She became a celebrity after the programme."] },
  "en-b1-1317": {
    add: [
      "We celebrated her birthday at the beach.",
      "The whole town celebrated the win.",
    ],
  },
  "en-b1-1318": {
    replace: "We watched an action movie on Saturday night.",
    add: ["The action movie was loud but fun."],
  },
  "en-b1-1319": { add: ["My favourite scene is the one in the rain."] },
  "en-b1-1320": { add: ["The main character is a teacher in a small town."] },
  "en-b1-1321": {
    add: [
      "The review in the paper was very positive.",
      "I read a review before booking the hotel.",
    ],
  },
  "en-b1-1322": {
    replace: "I read a spy thriller on the flight to Istanbul.",
    add: ["I like a thriller when I cannot sleep."]
  },
  "en-b1-1323": {
    replace: "We went to see a comedy at the cinema.",
    add: ["The comedy made the whole audience laugh."],
  },
  "en-b1-1324": { add: ["We talked about the play during the intermission."] },
  "en-b1-1325": { add: ["She got a small part in a new series."] },
  "en-b1-1326": { add: ["The campsite is next to the river."] },
  "en-b1-1327": {
    replace: "He sent me a short video clip of the dog.",
    add: ["The video clip has been watched a million times."],
  },
  "en-b1-1328": { add: ["We sunbathed on the beach all afternoon."] },
  "en-b1-1329": {
    replace: "We spent a day at the seaside and came home sunburnt.",
    add: ["We spent a week at the seaside in August."]
  },
  "en-b1-1330": { add: ["The audience clapped for five minutes."] },
  "en-b1-1331": { add: ["A statue of the poet stands in the square."] },
  "en-b1-1332": { add: ["I jog along the river three times a week."] },
  "en-b1-1333": { add: ["The circus comes to town every spring."] },
  "en-b1-1334": {
    replace: "She does yoga every morning before the children wake up.",
    add: ["She does yoga before breakfast."]
  },
  "en-b1-1335": { add: ["It was a pleasure to meet your family."] },
  "en-b1-1336": { add: ["He is writing a biography of a jazz singer."] },
  "en-b1-1337": { add: ["Food is an important part of every culture."] },
  "en-b1-1338": {
    replace: "She studied literature at university.",
    add: ["The literature on this subject is enormous."],
  },
  "en-b1-1339": { add: ["The sculpture in the park is made of stone."] },
  "en-b1-1340": { add: ["The series has ten episodes."] },
  "en-b1-1341": { add: ["The author signed books for an hour."] },
  "en-b1-1342": {
    add: [
      "He has little leisure now that he works nights.",
      "The hotel has a leisure centre with a pool.",
    ],
  },
  "en-b1-1343": { add: ["The exhibition runs until the end of May."] },
  "en-b1-1344": {
    replace: "We spent the afternoon in an art gallery near the river.",
    add: ["We spent the morning in the gallery."]
  },
  "en-b1-1345": { add: ["The police are still looking for the killer."] },
  "en-b1-1346": { add: ["The prisoner was released in June."] },
  "en-b1-1347": { add: ["The attack happened just after midnight."] },
  "en-b1-1348": {
    add: [
      "The thief took a phone and a wallet.",
      "A thief broke into the shop through the roof.",
    ],
  },
  "en-b1-1349": { add: ["They had a quarrel about the car."] },
  "en-b1-1350": { add: ["The bomb was found in a parked van."] },
  "en-b1-1351": {
    replace: "The court found him not guilty of any criminal offence.",
    add: ["The criminal was caught two days later."]
  },
  "en-b1-1352": { add: ["He spent five years in prison."] },
  "en-b1-1353": { add: ["The gun was never found."] },
  "en-b1-1354": {
    add: [
      "The first rule is to stay calm.",
      "The rules have not changed since 1999.",
    ],
  },
  "en-b1-1355": {
    replace: "The police are investigating a series of killings in the north.",
    add: ["The killing shocked the whole village."]
  },
  "en-b1-1356": {
    add: [
      "The murder remains unsolved.",
      "She was accused of murder.",
    ],
  },
  "en-b1-1357": { add: ["He was sent to jail for a year."] },
  "en-b1-1358": { add: ["Crime has fallen in this area."] },
  "en-b1-1359": {
    replace: "The murderer was caught after a week-long search of the woods.",
    add: ["The murderer was arrested in Spain."]
  },
  "en-b1-1360": { add: ["Two men robbed the post office."] },
  "en-b1-1361": {
    add: [
      "The police arrested two men outside.",
      "The arrest was made without trouble.",
    ],
  },
  "en-b1-1362": { add: ["The children were punished for coming home late."] },
  "en-b1-1363": { add: ["He left without a word of warning."] },
  "en-b1-1364": { add: ["The old boiler exploded in the basement."] },
  "en-b1-1365": { add: ["It is common sense to lock the door at night."] },
  "en-b1-1366": { add: ["The driver was called a hero after the fire."] },
  "en-b1-1367": {
    replace: "After the announcement there was a long silence in the hall.",
    add: ["There was a long silence after his question."]
  },
  "en-b1-1368": {
    replace: "The story made the front-page headline of every newspaper.",
    add: ["The headline said the road would reopen."]
  },
  "en-b1-1369": { add: ["The title of the book is a single word."] },
  "en-b1-1370": {
    add: [
      "He has no political ambitions.",
      "The decision was a political one.",
    ],
  },
  "en-b1-1371": {
    replace: "The election will be held in May, a year earlier than expected.",
    add: ["The election is in May."]
  },
  "en-b1-1372": {
    add: [
      "The government announced new funding for schools.",
      "The local government is responsible for the bins.",
    ],
  },
  "en-b1-1373": { add: ["Most people voted for the change."] },
  "en-b1-1374": {
    replace: "You need to take your passport to the embassy in person.",
    add: ["She went to the embassy to renew her passport."]
  },
  "en-b1-1375": { add: ["He treats criticism as if it were an enemy."] },
  "en-b1-1376": { add: ["The battle lasted three days."] },
  "en-b1-1377": {
    replace: "He served in the air force for twelve years before retiring.",
    add: ["Her brother joined the air force at twenty."]
  },
  "en-b1-1378": { add: ["Both sides want peace."] },
  "en-b1-1379": {
    add: [
      "The village is peaceful in the early morning.",
      "It was a peaceful protest with no trouble.",
    ],
  },
  "en-b1-1380": {
    add: [
      "In this society, people rarely live alone.",
      "The society meets on the first Tuesday.",
    ],
  },
  "en-b1-1381": { add: ["The leader spoke for twenty minutes."] },
  "en-b1-1382": { add: ["He served in the army for six years."] },
  "en-b1-1383": { add: ["The tree cast a long shadow over the grass."] },
  "en-b1-1384": { add: ["The rain ruined our picnic."] },
  "en-b1-1385": {
    add: [
      "She was treated for cancer last year.",
      "Smoking increases the risk of cancer.",
    ],
  },
  "en-b1-1386": { add: ["He took an aspirin and lay down."] },
  "en-b1-1387": { add: ["She has used a wheelchair since the accident."] },
  "en-b1-1388": { add: ["He felt weak after the illness."] },
  "en-b1-1389": {
    replace: "She stayed at home because she felt unwell after lunch.",
    add: ["She has been unwell since Monday."]
  },
  "en-b1-1390": { add: ["Take one tablet with water after food."] },
  "en-b1-1391": { add: ["His illness kept him at home for a month."] },
  "en-b1-1392": {
    replace: "His cough got worse during the night.",
    add: ["If the pain gets worse, call the doctor."],
  },
  "en-b1-1393": { add: ["She goes to a fitness class twice a week."] },
  "en-b1-1394": { add: ["The injection was more painful than I expected."] },
  "en-b1-1395": { add: ["I was exhausted after the night shift."] },
  "en-b1-1396": { add: ["He felt depressed for weeks after losing the job."] },
  "en-b1-1397": { add: ["The sight of the sea made her smile."] },
  "en-b1-1398": {
    replace: "An ambulance arrived within six minutes of the phone call.",
    add: ["An ambulance arrived within ten minutes."]
  },
  "en-b1-1399": { add: ["The child has an earache and a temperature."] },
  "en-b1-1400": { add: ["Sitting all day gives me a backache."] },
  "en-b1-1401": { add: ["The stress at work was affecting his sleep."] },
  "en-b1-1402": { add: ["Her father has been deaf since childhood."] },
  "en-b1-1403": { add: ["The plant is still alive after three weeks."] },
  "en-b1-1404": {
    add: [
      "She had an operation on her knee in March.",
      "The operation took two hours.",
    ],
  },
  "en-b1-1405": { add: ["He has been blind since birth."] },
  "en-b1-1406": { add: ["Take a deep breath and hold it."] },
  "en-b1-1407": { add: ["It is hard to breathe in this heat."] },
  "en-b1-1408": {
    add: [
      "The disease spread quickly through the village.",
      "Heart disease is common in his family.",
    ],
  },
  "en-b1-1409": { add: ["I have a sore throat and a headache."] },
  "en-b1-1410": {
    replace: "She keeps a first-aid kit in the boot of the car.",
    add: ["The first aid kit is in the car."]
  },
  "en-b1-1411": { add: ["The cut will bleed for a few minutes."] },
  "en-b1-1412": {
    replace: "Take one pill with water after breakfast each morning.",
    add: ["She takes a pill every morning."]
  },
  "en-b1-1413": { add: ["The pharmacy closes at six."] },
  "en-b1-1414": { add: ["He coughed all night and kept everyone awake."] },
  "en-b1-1415": {
    add: [
      "She has flu and will be off work all week.",
      "I had flu in January and it took two weeks.",
    ],
  },
  "en-b1-1416": { add: ["They decided to operate on his shoulder."] },
  "en-b1-1417": { add: ["The fever went down after two days."] },
  "en-b1-1418": { add: ["It is human to make mistakes."] },
  "en-b1-1419": { add: ["You need a prescription for these tablets."] },
  "en-b1-1420": { add: ["Two people were injured in the crash."] },
  "en-b1-1421": { add: ["My legs ache after the long walk."] },
  "en-b1-1422": { add: ["I relax by cooking on Sunday afternoons."] },
  "en-b1-1423": { add: ["Reading is my favourite form of relaxation."] },
  "en-b1-1424": {
    replace: "He goes to a clinic in the city for his back twice a week.",
    add: ["The clinic opens at eight."]
  },
  "en-b1-1425": {
    replace: "The training session lasts two hours and ends with questions.",
    add: ["The session lasts forty minutes."]
  },
  "en-b1-1426": { add: ["The depth of the pool is two metres."] },
  "en-b1-1427": { add: ["He has lost weight since the summer."] },
  "en-b1-1428": { add: ["A couple from the next street offered to help."] },
  "en-b1-1429": { add: ["The table is an unusual shape."] },
  "en-b1-1430": { add: ["There is a tube of cream in the drawer."] },
  "en-b1-1431": { add: ["A small quantity of salt is enough."] },
  "en-b1-1432": { add: ["The gap is only a millimeter wide."] },
  "en-b1-1433": { add: ["We bought a dozen eggs."] },
  "en-b1-1434": { add: ["He gave her a bunch of flowers."] },
  "en-b1-1435": { add: ["I would like a medium coffee, please."] },
  "en-b1-1436": { add: ["There was a pile of letters by the door."] },
  "en-b1-1437": {
    replace: "The next village is a mile away.",
    add: ["We walked for miles along the coast."],
  },
  "en-b1-1438": { add: ["The shelf is an inch too short."] },
  "en-b1-1439": { add: ["The length of the room is four metres."] },
  "en-b1-1440": { add: ["What is the height of the ceiling?"] },
  "en-b1-1441": { add: ["The parcel weighs just under two kilos."] },
  "en-b1-1442": { add: ["The maximum speed here is thirty."] },
  "en-b1-1443": { add: ["The minimum age to join is sixteen."] },
  "en-b1-1444": {
    replace: "Nearly forty percent of the staff now work from home.",
    add: ["Prices rose by five percent last year."]
  },
  "en-b1-1445": { add: ["She plays the flute in the school orchestra."] },
  "en-b1-1446": { add: ["The guitarist broke a string in the second song."] },
  "en-b1-1447": { add: ["He has played the trumpet since he was nine."] },
  "en-b1-1448": { add: ["The recording is not clear enough to hear."] },
  "en-b1-1449": { add: ["Turn the volume down, please."] },
  "en-b1-1450": {
    replace: "The orchestra tuned up while the audience found their seats.",
    add: ["The orchestra tuned before the concert."]
  },
  "en-b1-1451": { add: ["The festival is full of folk music and dancing."] },
  "en-b1-1452": { add: ["We lived there for six years."] },

};
