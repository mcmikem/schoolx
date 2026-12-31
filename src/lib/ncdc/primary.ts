import type { SubjectTerms } from "./types";

// Topic names, terms and period counts as printed in the NCDC primary
// syllabuses on ncdc.go.ug. "|n" is the number of periods, where stated.
export const PRIMARY: Record<number, Record<string, SubjectTerms>> = {
  4: {
    English: [
      ["Describing People and Objects|22", "Giving Directions", "What I Like and How I Feel"],
      ["Behaviour", "Shopping", "Time"],
      ["Expression of the Future", "Democracy"],
    ],
    Mathematics: [
      ["Set Concepts|8", "Whole Numbers|20", "Operations on Whole Numbers|20", "Patterns and Sequences|12"],
      ["Fractions|24", "2-Dimensional Geometry|18", "3-Dimensional Geometry|8", "Data Handling|12"],
      ["Money|16", "Time|16", "Length, Mass, Capacity|20", "Equations|8"],
    ],
    Science: [
      ["Plant Life", "Growing Crops", "Weather Changes Around Us", "Personal Hygiene"],
      ["Our Food", "Human Body Organs", "The Teeth", "Sanitation"],
      [
        "Communicable Intestinal Diseases & Worm Infestation",
        "Vectors and Diseases",
        "Accidents, Poisoning and First Aid",
        "Keeping Rabbits",
      ],
    ],
    "Social Studies": [
      ["Location of Our District in Uganda|16", "Physical Features in Our District|20"],
      ["Vegetation in Our District|25", "People in Our District|15"],
      ["Our Leaders in the District|25", "How to Meet People's Needs in Our District|25"],
    ],
  },
  5: {
    English: [
      ["Vehicle Repair and Maintenance|23", "Print Media|16", "Travelling|15"],
      ["Letter Writing|10", "Communication|74", "Culture|29"],
      ["Peace and Security|15", "Services (Banking)|16"],
    ],
    Mathematics: [
      ["Set Concepts", "Whole Numbers", "Operations on Whole Numbers", "Patterns and Sequences", "Fractions"],
      ["Fractions", "Lines, Angles and Geometrical Figures", "Data Handling", "Time"],
      ["Money", "Length, Mass and Capacity", "Integers", "Algebra"],
    ],
    Science: [
      ["Keeping Poultry and Bees", "Measurement", "Immunisation", "The Digestive System"],
      ["Components of the Environment: Soil", "Heat Energy", "Crop Growing", "Bacteria and Fungi"],
      [
        "Types of Changes: Biological, Physical and Chemical",
        "Keeping Goats, Sheep and Pigs",
        "Food and Nutrition",
        "Primary Health Care (PHC)",
      ],
    ],
    "Social Studies": [
      [
        "Location of Uganda on the Map of East Africa",
        "Physical Features in Uganda",
        "Climate of Uganda",
        "Vegetation in Uganda",
        "Natural Resources in Uganda",
      ],
      [
        "The People of Pre-Colonial Uganda",
        "Foreign Influence in Uganda",
        "How Uganda Became a Nation",
        "The Road to Independence",
      ],
      ["Uganda as an Independent Nation", "The Government of Uganda", "Population, Size and Distribution"],
    ],
  },
  6: {
    English: [
      ["Safety on the Road|36", "Debating|24"],
      ["Family Relationships|24", "Occupations|36"],
      ["Hotels|35", "Using a Dictionary|25"],
    ],
    Mathematics: [
      ["Set Concepts", "Whole Numbers", "Operations on Whole Numbers", "Patterns and Sequences"],
      ["Fractions", "Data Handling", "Money", "Distance, Time and Speed"],
      ["Length, Mass and Capacity", "Lines, Angles and Geometric Figures", "Integers", "Algebra"],
    ],
    Science: [
      ["Classification of Animals", "Sound Energy", "Circulatory System", "Alcohol, Smoking and Drugs in Society"],
      ["Classification of Plants", "Keeping Cattle", "Resources in the Environment", "Respiratory System"],
      ["Science at Home and in Our Community", "Accidents and First Aid", "Sanitation", "The Reproductive System"],
    ],
    "Social Studies": [
      ["The East African Community|50"],
      ["Major Resources of East Africa|30", "Transport and Communication|25"],
      ["The Road to Independence in East Africa|40", "Responsible Living in the East African Environment|15"],
    ],
  },
  7: {
    English: [
      ["School Holidays|30", "Letter Writing|28", "Examinations|26"],
      ["Electronic Media|27", "Rights, Responsibilities and Freedom|41"],
      ["Environmental Protection|25", "Ceremonies|47"],
    ],
    Mathematics: [
      ["Set Concepts|14", "Whole Numbers|20", "Operations on Whole Numbers|25", "Patterns and Sequences|11"],
      ["Fractions|16", "Integers|10", "Data Handling|19", "Geometric Construction|18", "Time|7"],
      ["Length, Mass and Capacity|18", "Algebra|20"],
    ],
    Science: [
      ["Muscular-Skeletal System|24", "Electricity and Magnetism|24", "Energy Resources in the Environment|12"],
      ["Simple Machines and Friction|24", "Excretory System|18", "Light Energy|18"],
      ["Interdependence of Things in the Environment|24", "Population and Health|24"],
    ],
    "Social Studies": [
      [
        "Location of Africa on the Map of the World|8",
        "Physical Features of Africa|12",
        "Climate of Africa|22",
        "Vegetation of Africa|18",
      ],
      [
        "The People of Africa, the Ethnic Groups and Settlement Patterns",
        "Foreign Influence in Africa|18",
        "Nationalism and the Road to Independence of Africa",
        "Post Independence Africa|10",
      ],
      ["Economic Developments in Africa|30", "Major World Organisations|10"],
    ],
  },
};
