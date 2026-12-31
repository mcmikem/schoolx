import type { SubjectTerms } from "./types";

// Programme planners of the NCDC Lower Secondary syllabuses on ncdc.go.ug
// (not the Accelerated Education Programme documents). Keyed by Senior class.
export const SECONDARY: Record<number, Record<string, SubjectTerms>> = {
  1: {
    English: [
      ["Personal Life and Family|24", "Finding Information|26", "Food|22"],
      ["At the Market|24", "Children at Work|24", "Environment and Pollution|24"],
      ["Urban and Rural Life|25", "Travel|29", "Experience of Secondary School|18"],
    ],
    Biology: [
      ["Introduction to Biology|8", "Cells|20", "Classification|8"],
      ["Classification (continued)|36"],
      ["Insects|20", "Flowering Plants|16"],
    ],
    Chemistry: [
      [
        "Chemistry and Society|6",
        "Experimental Chemistry|12",
        "States and Changes of States of Matter|9",
        "Using Materials|9",
      ],
      ["Temporary and Permanent Changes|16", "Mixtures, Elements and Compounds|20"],
      ["Air|10", "Water|14", "Rocks and Minerals|12"],
    ],
    Mathematics: [
      [
        "Number Bases|15",
        "Working with Integers|15",
        "Fractions, Percentages and Decimals|15",
        "Rectangular Cartesian Coordinates in 2 Dimensions|15",
      ],
      [
        "Geometric Construction Skills|12",
        "Sequence and Patterns|12",
        "Bearings|12",
        "General and Angle Properties of Geometric Figures|12",
        "Data Collection and Presentation|12",
      ],
      [
        "Reflection|12",
        "Equation of Lines and Curves|12",
        "Algebra 1|12",
        "Business Arithmetic|12",
        "Time and Time Tables|12",
      ],
    ],
    Physics: [
      ["Introduction to Physics|6", "Measurements in Physics|30"],
      ["States of Matter|10", "Effects of Forces|16", "Temperature Measurements|10"],
      [
        "Heat Transfer|12",
        "Expansion of Solids, Liquids and Gases|8",
        "Nature of Light: Reflection at Plane Surfaces|16",
      ],
    ],
    "Christian Religious Education": [
      ["Worship|24"],
      ["Christian Rituals and Celebrations|24"],
      ["Values in Christianity, Islam and African Traditional Religion|24"],
    ],
    Agriculture: [
      ["Introduction to Agriculture|24"],
      ["Farm Tools, Equipment and Implements|24"],
      ["Soil Science|12", "Vegetable Growing|12"],
    ],
    Entrepreneurship: [
      ["Introduction to Entrepreneurship Education|24"],
      ["Businesses in Uganda|12", "Business Ideas and Business Opportunities|12"],
      ["Business Start-up Process|18", "Introduction to Government Revenue|6"],
    ],
  },
  2: {
    English: [
      ["Modern Communication Technology|32", "Celebrations|25", "Parents and Children|21"],
      ["Anti-corruption|23", "Human Rights, Gender and Responsibilities|25", "Tourism, Maps and Giving Directions|21"],
      ["Tourism (continued)|16", "Leisure|27", "Appearance and Grooming|26"],
    ],
    Biology: [
      ["Physical and Chemical Properties of Soil|20", "Soil Erosion and Conservation|16"],
      ["Nutrition Types and Nutrient Compounds|11", "Nutrition in Green Plants|10", "Nutrition in Mammals|15"],
      ["Transport in Plants|18", "Transport in Animals|18"],
    ],
    Chemistry: [
      ["Acids and Alkalis|12", "Salts|12", "The Periodic Table|12"],
      ["Carbon in the Environment|36"],
      ["The Reactivity Series|36"],
    ],
    Mathematics: [
      [
        "Mappings and Relations|15",
        "Vectors and Translation|15",
        "Graphs|15",
        "Numerical Concept 1: Indices and Logarithms|15",
      ],
      ["Inequalities and Regions|12", "Algebra 2|12", "Similarities and Enlargement|14", "Circle|10", "Rotation|12"],
      [
        "Length and Area Properties of Two-Dimensional Figures|15",
        "Nets, Areas and Volumes of Solids|15",
        "Numerical Concept 2: Indices, Logarithms and Surds|15",
        "Set Theory|15",
      ],
    ],
    Physics: [
      ["Work, Energy and Power|20", "Turning Effect of Forces, Centre of Gravity and Stability|16"],
      [
        "Pressure in Solids and Fluids|16",
        "Mechanical Properties of Materials and Hooke's Law|12",
        "Reflection of Light at Curved Surfaces|8",
      ],
      ["Magnets and Magnetic Fields|10", "Electrostatics|8", "The Solar System|18"],
    ],
    "Christian Religious Education": [["Respect for Human Life|24"], ["Marriage|24"], ["Family|24"]],
    Agriculture: [
      ["Cereal Growing|12", "Root and Stem Tuber Growing or Legume and Oil Seed Growing|12"],
      ["Domestic Animal Rearing: Poultry, Fish, Rabbits or Goats|24"],
      ["Perennial Crop Production: Beverages, Fruits or Agroforestry|24"],
    ],
    Entrepreneurship: [
      ["Legal Forms of Business Ownership|14", "Production in Business|14"],
      ["Marketing in a Small Business Enterprise|18"],
      ["Money and Financial Institutions|20", "Taxation|6"],
    ],
  },
  3: {
    English: [
      ["Childhood Memories|22", "School Clubs|22", "Integrity|16"],
      ["Identity Crisis|18", "Relationships and Emotions|25", "Patriotism|15"],
      ["Patriotism (continued)|15", "Further Education|25", "Banking and Money|20"],
    ],
    Biology: [
      ["Gaseous Exchange|14", "Aerobic and Anaerobic Respiration|15", "Excretion in Animals|19"],
      ["Chemical Coordination in Humans|18", "Nervous Coordination in Humans|22", "Receptor Organs in Man|8"],
      ["Locomotion in Mammals|20", "Growth in Plants and Animals|12", "Development in Plants and Animals|16"],
    ],
    Chemistry: [
      ["Carbon in Life|30", "Structures and Bonds|18"],
      ["Formulae, Stoichiometry and Mole Concept|30", "Properties and Structures of Substances|18"],
      ["Fossil Fuels|20", "Chemical Reactions|28"],
    ],
    Mathematics: [
      ["Equation of a Straight Line|15", "Trigonometry 1|15", "Data Collection and Display|15", "Vectors|15"],
      [
        "Ratios and Proportions|12",
        "Business Mathematics|12",
        "Trigonometry 2|12",
        "Matrices|12",
        "Matrix Transformations|12",
      ],
      ["Simultaneous Equations|15", "Probability|15", "Quadratic Equations|15", "Circle Properties|15"],
    ],
    Physics: [
      ["Linear and Non-linear Motion|30", "Refraction, Dispersion and Colour|18"],
      ["Lenses and Optical Instruments|18", "General Wave Properties|16", "Sound Waves|14"],
      ["Heat Quantities and Vapours|20", "Stars and Galaxies|14", "Satellites and Communication|14"],
    ],
    "Christian Religious Education": [["Work|36"], ["Wealth and Development|36"], ["Leisure|36"]],
    Agriculture: [
      ["Cattle Production|48"],
      ["Livestock Feed Making|24", "Pasture Management and Conservation or Hydroponic Farming|24"],
      ["Financial Services and Money in Agriculture|24", "Farm Buildings and Farm Structures|24"],
    ],
    Entrepreneurship: [
      ["Business Planning|48"],
      ["Introduction to Principles of Accounting|48"],
      ["Introduction to Principles of Accounting (continued)|34", "Tax Administration|14"],
    ],
  },
  4: {
    English: [
      ["Leadership|20", "The Media|20", "Culture|15"],
      ["Culture (continued)|15", "Choosing a Career|30", "Applying for a Job|30"],
      ["Globalization|25"],
    ],
    Biology: [
      ["Asexual Reproduction in Plants|10", "Sexual Reproduction in Plants|16", "Sexual Reproduction in Humans|22"],
      ["Inheritance|20", "Variation and Selection|13", "Concept of Ecology|3", "Food Chains and Food Webs|12"],
      ["Associations in Biological Communities|18", "Humans and the Natural Environment|20"],
    ],
    Chemistry: [
      ["Oxidation and Reduction Reactions|18", "Industrial Processes|30"],
      ["Trends in the Periodic Table|20", "Energy Changes during Chemical Reactions|28"],
      ["Chemicals for Consumers|20", "Nuclear Processes|12"],
    ],
    Mathematics: [
      ["Composite Functions|20", "Equations and Inequalities|20", "Linear Programming|20"],
      ["Loci|20", "Lines and Planes in Three Dimensions|20"],
      [],
    ],
    Physics: [
      ["Introduction to Current Electricity|14", "Voltage, Resistance and Ohm's Law|18", "Electromagnetic Effects|16"],
      ["Electric Energy Distribution and Consumption|28", "Atomic Models|20"],
      ["Nuclear Processes|20", "Digital Electronics|20"],
    ],
    "Christian Religious Education": [["Peace|36"], ["Justice|36"], ["Conflict Resolution|36"]],
    Agriculture: [
      ["Value Addition to Domestic Milk and Meat Products|24", "Biotechnology and Biosafety in Agriculture|24"],
      ["Land Tenure System|24", "Cooperatives and Self-help Groups in Agriculture|24"],
      ["Value Addition to Agro-wastes and By-products|24", "Value Addition to Vegetables or Fruits|24"],
    ],
    Entrepreneurship: [
      ["Insurance|48"],
      ["International Trade|48"],
      ["Tax Compliance|20", "Basic Tax Computations|20"],
    ],
  },
};
