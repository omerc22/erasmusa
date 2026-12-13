export interface UniversityCatalogEntry {
  readonly id: string;
  readonly name: string;
  readonly erasmus_code: string;
  readonly city: string;
  readonly country: string;
  readonly domain: string;
  readonly domains: readonly string[];
  readonly aliases: readonly string[];
}

interface RawUniSeed {
  readonly codeSuffix: string;
  readonly name: string;
  readonly erasmus_code: string;
  readonly city: string;
  readonly country: string;
  readonly domains: readonly string[];
  readonly aliases: readonly string[];
}

const RAW_ERASMUS_UNIVERSITIES: readonly RawUniSeed[] = [
  // Turkey
  { codeSuffix: '101', name: 'Istanbul Technical University', erasmus_code: 'TR ISTANBU04', city: 'Istanbul', country: 'Turkey', domains: ['itu.edu.tr'], aliases: ['ITU', 'Istanbul Teknik Universitesi'] },
  { codeSuffix: '102', name: 'Istanbul University', erasmus_code: 'TR ISTANBU03', city: 'Istanbul', country: 'Turkey', domains: ['istanbul.edu.tr', 'iu.edu.tr', 'ogr.iu.edu.tr'], aliases: ['IU', 'Istanbul Universitesi'] },
  { codeSuffix: '103', name: 'Bogazici University', erasmus_code: 'TR ISTANBU01', city: 'Istanbul', country: 'Turkey', domains: ['boun.edu.tr', 'bogazici.edu.tr'], aliases: ['BOUN', 'Bogazici Universitesi'] },
  { codeSuffix: '104', name: 'Middle East Technical University', erasmus_code: 'TR ANKARA04', city: 'Ankara', country: 'Turkey', domains: ['metu.edu.tr'], aliases: ['METU', 'ODTU', 'Orta Dogu Teknik Universitesi'] },
  { codeSuffix: '105', name: 'Bilkent University', erasmus_code: 'TR ANKARA07', city: 'Ankara', country: 'Turkey', domains: ['bilkent.edu.tr', 'ug.bilkent.edu.tr'], aliases: ['Bilkent'] },
  { codeSuffix: '106', name: 'Hacettepe University', erasmus_code: 'TR ANKARA03', city: 'Ankara', country: 'Turkey', domains: ['hacettepe.edu.tr'], aliases: ['Hacettepe'] },
  { codeSuffix: '107', name: 'Ankara University', erasmus_code: 'TR ANKARA01', city: 'Ankara', country: 'Turkey', domains: ['ankara.edu.tr'], aliases: ['Ankara Universitesi'] },
  { codeSuffix: '108', name: 'Ege University', erasmus_code: 'TR IZMIR02', city: 'Izmir', country: 'Turkey', domains: ['ege.edu.tr'], aliases: ['Ege Universitesi'] },
  { codeSuffix: '109', name: 'Yildiz Technical University', erasmus_code: 'TR ISTANBU07', city: 'Istanbul', country: 'Turkey', domains: ['yildiz.edu.tr', 'std.yildiz.edu.tr'], aliases: ['YTU', 'Yildiz Teknik'] },
  { codeSuffix: '110', name: 'Marmara University', erasmus_code: 'TR ISTANBU05', city: 'Istanbul', country: 'Turkey', domains: ['marmara.edu.tr', 'marun.edu.tr'], aliases: ['Marmara Universitesi'] },
  { codeSuffix: '111', name: 'Koc University', erasmus_code: 'TR ISTANBU17', city: 'Istanbul', country: 'Turkey', domains: ['ku.edu.tr'], aliases: ['KU', 'Koc Universitesi'] },
  { codeSuffix: '112', name: 'Sabanci University', erasmus_code: 'TR ISTANBU22', city: 'Istanbul', country: 'Turkey', domains: ['sabanciuniv.edu'], aliases: ['Sabanci'] },
  { codeSuffix: '113', name: 'Galatasaray University', erasmus_code: 'TR ISTANBU02', city: 'Istanbul', country: 'Turkey', domains: ['gsu.edu.tr'], aliases: ['GSU', 'Galatasaray Universitesi'] },
  { codeSuffix: '114', name: 'Mimar Sinan Fine Arts University', erasmus_code: 'TR ISTANBU06', city: 'Istanbul', country: 'Turkey', domains: ['msgsu.edu.tr'], aliases: ['MSGSU'] },
  { codeSuffix: '115', name: 'Istanbul Bilgi University', erasmus_code: 'TR ISTANBU11', city: 'Istanbul', country: 'Turkey', domains: ['bilgi.edu.tr', 'bilgiedu.net'], aliases: ['Bilgi'] },
  { codeSuffix: '116', name: 'Bahcesehir University', erasmus_code: 'TR ISTANBU08', city: 'Istanbul', country: 'Turkey', domains: ['bau.edu.tr', 'bahcesehir.edu.tr'], aliases: ['BAU'] },
  { codeSuffix: '117', name: 'Yeditepe University', erasmus_code: 'TR ISTANBU21', city: 'Istanbul', country: 'Turkey', domains: ['yeditepe.edu.tr'], aliases: ['Yeditepe'] },
  { codeSuffix: '118', name: 'Ozyegin University', erasmus_code: 'TR ISTANBU33', city: 'Istanbul', country: 'Turkey', domains: ['ozyegin.edu.tr'], aliases: ['OzU'] },
  { codeSuffix: '119', name: 'Kadir Has University', erasmus_code: 'TR ISTANBU14', city: 'Istanbul', country: 'Turkey', domains: ['khas.edu.tr'], aliases: ['KHAS'] },
  { codeSuffix: '120', name: 'Dokuz Eylul University', erasmus_code: 'TR IZMIR01', city: 'Izmir', country: 'Turkey', domains: ['deu.edu.tr'], aliases: ['DEU'] },
  { codeSuffix: '121', name: 'Izmir Institute of Technology', erasmus_code: 'TR IZMIR03', city: 'Izmir', country: 'Turkey', domains: ['iyte.edu.tr'], aliases: ['IYTE', 'IZTECH'] },
  { codeSuffix: '122', name: 'Gazi University', erasmus_code: 'TR ANKARA02', city: 'Ankara', country: 'Turkey', domains: ['gazi.edu.tr'], aliases: ['Gazi'] },
  { codeSuffix: '123', name: 'TOBB University of Economics and Technology', erasmus_code: 'TR ANKARA11', city: 'Ankara', country: 'Turkey', domains: ['etu.edu.tr'], aliases: ['TOBB ETU'] },
  { codeSuffix: '124', name: 'Anadolu University', erasmus_code: 'TR ESKISEH01', city: 'Eskisehir', country: 'Turkey', domains: ['anadolu.edu.tr'], aliases: ['Anadolu'] },
  { codeSuffix: '125', name: 'Akdeniz University', erasmus_code: 'TR ANTALYA01', city: 'Antalya', country: 'Turkey', domains: ['akdeniz.edu.tr'], aliases: ['Akdeniz'] },
  { codeSuffix: '126', name: 'Istanbul University-Cerrahpasa', erasmus_code: 'TR ISTANBU64', city: 'Istanbul', country: 'Turkey', domains: ['iuc.edu.tr', 'ogr.iuc.edu.tr'], aliases: ['IUC', 'Cerrahpasa'] },

  // Germany
  { codeSuffix: '201', name: 'Technical University of Munich', erasmus_code: 'D MUNCHEN02', city: 'Munich', country: 'Germany', domains: ['tum.de', 'mytum.de'], aliases: ['TUM', 'Technische Universitat Munchen'] },
  { codeSuffix: '202', name: 'Ludwig Maximilian University of Munich', erasmus_code: 'D MUNCHEN01', city: 'Munich', country: 'Germany', domains: ['lmu.de', 'campus.lmu.de'], aliases: ['LMU', 'LMU Munich'] },
  { codeSuffix: '203', name: 'Technical University of Berlin', erasmus_code: 'D BERLIN02', city: 'Berlin', country: 'Germany', domains: ['tu-berlin.de', 'campus.tu-berlin.de'], aliases: ['TU Berlin', 'Technische Universitat Berlin'] },
  { codeSuffix: '204', name: 'Humboldt University of Berlin', erasmus_code: 'D BERLIN13', city: 'Berlin', country: 'Germany', domains: ['hu-berlin.de'], aliases: ['HU Berlin', 'Humboldt-Universitat zu Berlin'] },
  { codeSuffix: '205', name: 'Freie Universitat Berlin', erasmus_code: 'D BERLIN01', city: 'Berlin', country: 'Germany', domains: ['fu-berlin.de', 'zedat.fu-berlin.de'], aliases: ['FU Berlin', 'Free University of Berlin'] },
  { codeSuffix: '206', name: 'RWTH Aachen University', erasmus_code: 'D AACHEN01', city: 'Aachen', country: 'Germany', domains: ['rwth-aachen.de'], aliases: ['RWTH Aachen'] },
  { codeSuffix: '207', name: 'Heidelberg University', erasmus_code: 'D HEIDELB01', city: 'Heidelberg', country: 'Germany', domains: ['uni-heidelberg.de'], aliases: ['Ruprecht-Karls-Universitat Heidelberg'] },
  { codeSuffix: '208', name: 'University of Hamburg', erasmus_code: 'D HAMBURG01', city: 'Hamburg', country: 'Germany', domains: ['uni-hamburg.de'], aliases: ['UHH', 'Universitat Hamburg'] },
  { codeSuffix: '209', name: 'Karlsruhe Institute of Technology', erasmus_code: 'D KARLSRU01', city: 'Karlsruhe', country: 'Germany', domains: ['kit.edu', 'student.kit.edu'], aliases: ['KIT'] },
  { codeSuffix: '210', name: 'Technical University of Dresden', erasmus_code: 'D DRESDEN02', city: 'Dresden', country: 'Germany', domains: ['tu-dresden.de'], aliases: ['TU Dresden'] },
  { codeSuffix: '211', name: 'University of Cologne', erasmus_code: 'D KOLN01', city: 'Cologne', country: 'Germany', domains: ['uni-koeln.de', 'smail.uni-koeln.de'], aliases: ['Universitat zu Koln'] },
  { codeSuffix: '212', name: 'Goethe University Frankfurt', erasmus_code: 'D FRANKFU01', city: 'Frankfurt', country: 'Germany', domains: ['uni-frankfurt.de'], aliases: ['Goethe-Universitat'] },
  { codeSuffix: '213', name: 'University of Freiburg', erasmus_code: 'D FREIBUR01', city: 'Freiburg', country: 'Germany', domains: ['uni-freiburg.de'], aliases: ['Albert-Ludwigs-Universitat'] },
  { codeSuffix: '214', name: 'University of Stuttgart', erasmus_code: 'D STUTTGA01', city: 'Stuttgart', country: 'Germany', domains: ['uni-stuttgart.de'], aliases: ['Universitat Stuttgart'] },
  { codeSuffix: '215', name: 'University of Bonn', erasmus_code: 'D BONN01', city: 'Bonn', country: 'Germany', domains: ['uni-bonn.de'], aliases: ['Rheinische Friedrich-Wilhelms-Universitat'] },

  // Poland
  { codeSuffix: '301', name: 'University of Warsaw', erasmus_code: 'PL WARSZAW01', city: 'Warsaw', country: 'Poland', domains: ['uw.edu.pl', 'student.uw.edu.pl'], aliases: ['UW', 'Uniwersytet Warszawski'] },
  { codeSuffix: '302', name: 'Warsaw University of Technology', erasmus_code: 'PL WARSZAW02', city: 'Warsaw', country: 'Poland', domains: ['pw.edu.pl'], aliases: ['WUT', 'Politechnika Warszawska'] },
  { codeSuffix: '303', name: 'Adam Mickiewicz University, Poznan', erasmus_code: 'PL POZNAN01', city: 'Poznan', country: 'Poland', domains: ['amu.edu.pl'], aliases: ['AMU', 'UAM Poznan'] },
  { codeSuffix: '304', name: 'Poznan University of Technology', erasmus_code: 'PL POZNAN02', city: 'Poznan', country: 'Poland', domains: ['put.poznan.pl', 'student.put.poznan.pl'], aliases: ['PUT', 'Politechnika Poznanska'] },
  { codeSuffix: '305', name: 'Jagiellonian University', erasmus_code: 'PL KRAKOW01', city: 'Krakow', country: 'Poland', domains: ['uj.edu.pl', 'student.uj.edu.pl'], aliases: ['UJ', 'Uniwersytet Jagiellonski'] },
  { codeSuffix: '306', name: 'AGH University of Krakow', erasmus_code: 'PL KRAKOW02', city: 'Krakow', country: 'Poland', domains: ['agh.edu.pl', 'student.agh.edu.pl'], aliases: ['AGH'] },
  { codeSuffix: '307', name: 'Wroclaw University of Science and Technology', erasmus_code: 'PL WROCLAW02', city: 'Wroclaw', country: 'Poland', domains: ['pwr.edu.pl', 'student.pwr.edu.pl'], aliases: ['PWr', 'Politechnika Wroclawska'] },
  { codeSuffix: '308', name: 'University of Wroclaw', erasmus_code: 'PL WROCLAW01', city: 'Wroclaw', country: 'Poland', domains: ['uwr.edu.pl'], aliases: ['UWr', 'Uniwersytet Wroclawski'] },
  { codeSuffix: '309', name: 'Gdansk University of Technology', erasmus_code: 'PL GDANSK02', city: 'Gdansk', country: 'Poland', domains: ['pg.edu.pl', 'student.pg.edu.pl'], aliases: ['GUT', 'Politechnika Gdanska'] },
  { codeSuffix: '310', name: 'University of Gdansk', erasmus_code: 'PL GDANSK01', city: 'Gdansk', country: 'Poland', domains: ['ug.edu.pl'], aliases: ['UG', 'Uniwersytet Gdanski'] },
  { codeSuffix: '311', name: 'Poznan University of Economics and Business', erasmus_code: 'PL POZNAN03', city: 'Poznan', country: 'Poland', domains: ['ue.poznan.pl'], aliases: ['PUEB', 'UEP Poznan'] },
  { codeSuffix: '312', name: 'Lodz University of Technology', erasmus_code: 'PL LODZ02', city: 'Lodz', country: 'Poland', domains: ['p.lodz.pl'], aliases: ['TUL', 'Politechnika Lodzka'] },
  { codeSuffix: '313', name: 'University of Lodz', erasmus_code: 'PL LODZ01', city: 'Lodz', country: 'Poland', domains: ['uni.lodz.pl'], aliases: ['UL', 'Uniwersytet Lodzki'] },
  { codeSuffix: '314', name: 'Nicolaus Copernicus University in Torun', erasmus_code: 'PL TORUN01', city: 'Torun', country: 'Poland', domains: ['umk.pl'], aliases: ['NCU', 'UMK'] },
  { codeSuffix: '315', name: 'Silesian University of Technology', erasmus_code: 'PL GLIWICE01', city: 'Gliwice', country: 'Poland', domains: ['polsl.pl'], aliases: ['Politechnika Slaska'] },

  // Italy
  { codeSuffix: '401', name: 'University of Bologna', erasmus_code: 'I BOLOGNA01', city: 'Bologna', country: 'Italy', domains: ['unibo.it', 'studio.unibo.it'], aliases: ['Alma Mater Studiorum', 'Universita di Bologna'] },
  { codeSuffix: '402', name: 'Politecnico di Milano', erasmus_code: 'I MILANO02', city: 'Milan', country: 'Italy', domains: ['polimi.it', 'mail.polimi.it'], aliases: ['PoliMi', 'Polytechnic University of Milan'] },
  { codeSuffix: '403', name: 'Sapienza University of Rome', erasmus_code: 'I ROMA01', city: 'Rome', country: 'Italy', domains: ['uniroma1.it', 'studenti.uniroma1.it'], aliases: ['Sapienza', 'Universita di Roma La Sapienza'] },
  { codeSuffix: '404', name: 'University of Padua', erasmus_code: 'I PADOVA01', city: 'Padua', country: 'Italy', domains: ['unipd.it', 'studenti.unipd.it'], aliases: ['UniPD', 'Universita degli Studi di Padova'] },
  { codeSuffix: '405', name: 'Politecnico di Torino', erasmus_code: 'I TORINO02', city: 'Turin', country: 'Italy', domains: ['polito.it', 'studenti.polito.it'], aliases: ['PoliTo'] },
  { codeSuffix: '406', name: 'University of Milan', erasmus_code: 'I MILANO01', city: 'Milan', country: 'Italy', domains: ['unimi.it', 'studenti.unimi.it'], aliases: ['UniMi', 'Statale di Milano'] },
  { codeSuffix: '407', name: 'University of Florence', erasmus_code: 'I FIRENZE01', city: 'Florence', country: 'Italy', domains: ['unifi.it', 'stud.unifi.it'], aliases: ['UniFI', 'Universita di Firenze'] },
  { codeSuffix: '408', name: 'University of Naples Federico II', erasmus_code: 'I NAPOLI01', city: 'Naples', country: 'Italy', domains: ['unina.it', 'studenti.unina.it'], aliases: ['UniNA'] },
  { codeSuffix: '409', name: 'University of Turin', erasmus_code: 'I TORINO01', city: 'Turin', country: 'Italy', domains: ['unito.it', 'edu.unito.it'], aliases: ['UniTO'] },
  { codeSuffix: '410', name: 'University of Pisa', erasmus_code: 'I PISA01', city: 'Pisa', country: 'Italy', domains: ['unipi.it', 'studenti.unipi.it'], aliases: ['UniPI'] },
  { codeSuffix: '411', name: 'Ca Foscari University of Venice', erasmus_code: 'I VENEZIA01', city: 'Venice', country: 'Italy', domains: ['unive.it', 'stud.unive.it'], aliases: ['Ca Foscari'] },
  { codeSuffix: '412', name: 'Bocconi University', erasmus_code: 'I MILANO04', city: 'Milan', country: 'Italy', domains: ['unibocconi.it', 'studbocconi.it'], aliases: ['Bocconi'] },

  // France
  { codeSuffix: '501', name: 'Sorbonne University', erasmus_code: 'F PARIS468', city: 'Paris', country: 'France', domains: ['sorbonne-universite.fr', 'etu.sorbonne-universite.fr'], aliases: ['Sorbonne Universite'] },
  { codeSuffix: '502', name: 'Universite Paris-Saclay', erasmus_code: 'F PARIS481', city: 'Paris', country: 'France', domains: ['universite-paris-saclay.fr'], aliases: ['Paris-Saclay'] },
  { codeSuffix: '503', name: 'Sciences Po Paris', erasmus_code: 'F PARIS014', city: 'Paris', country: 'France', domains: ['sciencespo.fr'], aliases: ['Sciences Po'] },
  { codeSuffix: '504', name: 'INSA Lyon', erasmus_code: 'F LYON12', city: 'Lyon', country: 'France', domains: ['insa-lyon.fr'], aliases: ['Institut National des Sciences Appliquees de Lyon'] },
  { codeSuffix: '505', name: 'Aix-Marseille University', erasmus_code: 'F MARSEIL84', city: 'Marseille', country: 'France', domains: ['univ-amu.fr', 'etu.univ-amu.fr'], aliases: ['AMU Marseille'] },
  { codeSuffix: '506', name: 'Universite Paris Cite', erasmus_code: 'F PARIS482', city: 'Paris', country: 'France', domains: ['u-paris.fr', 'etu.u-paris.fr'], aliases: ['Paris Cite'] },
  { codeSuffix: '507', name: 'Universite PSL', erasmus_code: 'F PARIS467', city: 'Paris', country: 'France', domains: ['psl.eu'], aliases: ['PSL Paris'] },
  { codeSuffix: '508', name: 'University of Strasbourg', erasmus_code: 'F STRASBO48', city: 'Strasbourg', country: 'France', domains: ['unistra.fr', 'etu.unistra.fr'], aliases: ['Unistra'] },
  { codeSuffix: '509', name: 'Universite Grenoble Alpes', erasmus_code: 'F GRENOBL55', city: 'Grenoble', country: 'France', domains: ['univ-grenoble-alpes.fr'], aliases: ['UGA'] },
  { codeSuffix: '510', name: 'University of Bordeaux', erasmus_code: 'F BORDEAU58', city: 'Bordeaux', country: 'France', domains: ['u-bordeaux.fr'], aliases: ['Universite de Bordeaux'] },

  // Netherlands & Belgium
  { codeSuffix: '601', name: 'Delft University of Technology', erasmus_code: 'NL DELFT01', city: 'Delft', country: 'Netherlands', domains: ['tudelft.nl', 'student.tudelft.nl'], aliases: ['TU Delft'] },
  { codeSuffix: '602', name: 'University of Amsterdam', erasmus_code: 'NL AMSTERD01', city: 'Amsterdam', country: 'Netherlands', domains: ['uva.nl', 'student.uva.nl'], aliases: ['UvA', 'Universiteit van Amsterdam'] },
  { codeSuffix: '603', name: 'Eindhoven University of Technology', erasmus_code: 'NL EINDHOV17', city: 'Eindhoven', country: 'Netherlands', domains: ['tue.nl', 'student.tue.nl'], aliases: ['TU/e', 'TU Eindhoven'] },
  { codeSuffix: '604', name: 'Utrecht University', erasmus_code: 'NL UTRECHT01', city: 'Utrecht', country: 'Netherlands', domains: ['uu.nl', 'students.uu.nl'], aliases: ['UU', 'Universiteit Utrecht'] },
  { codeSuffix: '605', name: 'KU Leuven', erasmus_code: 'B LEUVEN01', city: 'Leuven', country: 'Belgium', domains: ['kuleuven.be', 'student.kuleuven.be'], aliases: ['Katholieke Universiteit Leuven'] },
  { codeSuffix: '606', name: 'Ghent University', erasmus_code: 'B GENT01', city: 'Ghent', country: 'Belgium', domains: ['ugent.be'], aliases: ['UGent', 'Universiteit Gent'] },
  { codeSuffix: '607', name: 'Leiden University', erasmus_code: 'NL LEIDEN01', city: 'Leiden', country: 'Netherlands', domains: ['leidenuniv.nl', 'umail.leidenuniv.nl'], aliases: ['Universiteit Leiden'] },
  { codeSuffix: '608', name: 'Erasmus University Rotterdam', erasmus_code: 'NL ROTTERD01', city: 'Rotterdam', country: 'Netherlands', domains: ['eur.nl', 'student.eur.nl'], aliases: ['EUR'] },
  { codeSuffix: '609', name: 'University of Groningen', erasmus_code: 'NL GRONING01', city: 'Groningen', country: 'Netherlands', domains: ['rug.nl', 'student.rug.nl'], aliases: ['RUG'] },
  { codeSuffix: '610', name: 'Vrije Universiteit Amsterdam', erasmus_code: 'NL AMSTERD02', city: 'Amsterdam', country: 'Netherlands', domains: ['vu.nl', 'student.vu.nl'], aliases: ['VU Amsterdam'] },
  { codeSuffix: '611', name: 'Universite libre de Bruxelles', erasmus_code: 'B BRUXEL04', city: 'Brussels', country: 'Belgium', domains: ['ulb.be'], aliases: ['ULB'] },
  { codeSuffix: '612', name: 'UCLouvain', erasmus_code: 'B LOUVAIN01', city: 'Louvain-la-Neuve', country: 'Belgium', domains: ['uclouvain.be', 'student.uclouvain.be'], aliases: ['Universite catholique de Louvain'] },

  // Spain & Portugal
  { codeSuffix: '701', name: 'Complutense University of Madrid', erasmus_code: 'E MADRID03', city: 'Madrid', country: 'Spain', domains: ['ucm.es'], aliases: ['UCM', 'Universidad Complutense de Madrid'] },
  { codeSuffix: '702', name: 'Technical University of Madrid', erasmus_code: 'E MADRID05', city: 'Madrid', country: 'Spain', domains: ['upm.es', 'alumnos.upm.es'], aliases: ['UPM', 'Universidad Politecnica de Madrid'] },
  { codeSuffix: '703', name: 'University of Barcelona', erasmus_code: 'E BARCELO01', city: 'Barcelona', country: 'Spain', domains: ['ub.edu', 'alumnes.ub.edu'], aliases: ['UB', 'Universitat de Barcelona'] },
  { codeSuffix: '704', name: 'Universitat Politecnica de Catalunya', erasmus_code: 'E BARCELO03', city: 'Barcelona', country: 'Spain', domains: ['upc.edu', 'estudiantat.upc.edu'], aliases: ['UPC BarcelonaTech'] },
  { codeSuffix: '705', name: 'University of Granada', erasmus_code: 'E GRANADA01', city: 'Granada', country: 'Spain', domains: ['ugr.es', 'correo.ugr.es'], aliases: ['UGR', 'Universidad de Granada'] },
  { codeSuffix: '706', name: 'University of Lisbon', erasmus_code: 'P LISBOA109', city: 'Lisbon', country: 'Portugal', domains: ['ulisboa.pt', 'tecnico.ulisboa.pt'], aliases: ['ULisboa', 'Instituto Superior Tecnico'] },
  { codeSuffix: '707', name: 'University of Porto', erasmus_code: 'P PORTO02', city: 'Porto', country: 'Portugal', domains: ['up.pt', 'fe.up.pt'], aliases: ['UPorto', 'Universidade do Porto'] },
  { codeSuffix: '708', name: 'Autonomous University of Madrid', erasmus_code: 'E MADRID04', city: 'Madrid', country: 'Spain', domains: ['uam.es', 'estudiante.uam.es'], aliases: ['UAM Madrid'] },
  { codeSuffix: '709', name: 'Carlos III University of Madrid', erasmus_code: 'E MADRID14', city: 'Madrid', country: 'Spain', domains: ['uc3m.es', 'alumnos.uc3m.es'], aliases: ['UC3M'] },
  { codeSuffix: '710', name: 'University of Valencia', erasmus_code: 'E VALENCI01', city: 'Valencia', country: 'Spain', domains: ['uv.es', 'alumni.uv.es'], aliases: ['UV', 'Universitat de Valencia'] },
  { codeSuffix: '711', name: 'Universitat Politecnica de Valencia', erasmus_code: 'E VALENCI02', city: 'Valencia', country: 'Spain', domains: ['upv.es'], aliases: ['UPV Valencia'] },
  { codeSuffix: '712', name: 'University of Seville', erasmus_code: 'E SEVILLA01', city: 'Seville', country: 'Spain', domains: ['us.es', 'alum.us.es'], aliases: ['Universidad de Sevilla'] },
  { codeSuffix: '713', name: 'University of Coimbra', erasmus_code: 'P COIMBRA01', city: 'Coimbra', country: 'Portugal', domains: ['uc.pt', 'student.uc.pt'], aliases: ['Universidade de Coimbra'] },
  { codeSuffix: '714', name: 'NOVA University Lisbon', erasmus_code: 'P LISBOA03', city: 'Lisbon', country: 'Portugal', domains: ['unl.pt', 'fct.unl.pt'], aliases: ['NOVA Lisbon'] },

  // Central, Northern & International Exchange
  { codeSuffix: '801', name: 'Charles University', erasmus_code: 'CZ PRAHA07', city: 'Prague', country: 'Czechia', domains: ['cuni.cz'], aliases: ['Univerzita Karlova'] },
  { codeSuffix: '802', name: 'Czech Technical University in Prague', erasmus_code: 'CZ PRAHA10', city: 'Prague', country: 'Czechia', domains: ['cvut.cz'], aliases: ['CTU Prague', 'CVUT'] },
  { codeSuffix: '803', name: 'University of Vienna', erasmus_code: 'A WIEN01', city: 'Vienna', country: 'Austria', domains: ['univie.ac.at'], aliases: ['Universitat Wien'] },
  { codeSuffix: '804', name: 'TU Wien', erasmus_code: 'A WIEN02', city: 'Vienna', country: 'Austria', domains: ['tuwien.ac.at'], aliases: ['Vienna University of Technology'] },
  { codeSuffix: '805', name: 'ETH Zurich', erasmus_code: 'CH ZURICH07', city: 'Zurich', country: 'Switzerland', domains: ['ethz.ch', 'student.ethz.ch'], aliases: ['ETH', 'Swiss Federal Institute of Technology'] },
  { codeSuffix: '806', name: 'EPFL', erasmus_code: 'CH LAUSANN06', city: 'Lausanne', country: 'Switzerland', domains: ['epfl.ch'], aliases: ['Ecole Polytechnique Federale de Lausanne'] },
  { codeSuffix: '807', name: 'Lund University', erasmus_code: 'S LUND01', city: 'Lund', country: 'Sweden', domains: ['lu.se', 'student.lu.se'], aliases: ['Lunds universitet'] },
  { codeSuffix: '808', name: 'KTH Royal Institute of Technology', erasmus_code: 'S STOCKHO04', city: 'Stockholm', country: 'Sweden', domains: ['kth.se'], aliases: ['KTH'] },
  { codeSuffix: '809', name: 'University of Helsinki', erasmus_code: 'SF HELSINK01', city: 'Helsinki', country: 'Finland', domains: ['helsinki.fi'], aliases: ['Helsingin yliopisto'] },
  { codeSuffix: '810', name: 'Aalto University', erasmus_code: 'SF ESPOO12', city: 'Espoo', country: 'Finland', domains: ['aalto.fi'], aliases: ['Aalto'] },
  { codeSuffix: '811', name: 'University of Copenhagen', erasmus_code: 'DK KOBENHA01', city: 'Copenhagen', country: 'Denmark', domains: ['ku.dk', 'alumni.ku.dk'], aliases: ['UCPH', 'Kobenhavns Universitet'] },
  { codeSuffix: '812', name: 'NTNU Norwegian University of Science and Technology', erasmus_code: 'N TRONDHE01', city: 'Trondheim', country: 'Norway', domains: ['ntnu.no', 'stud.ntnu.no'], aliases: ['NTNU'] },
  { codeSuffix: '813', name: 'Trinity College Dublin', erasmus_code: 'IRL DUBLIN01', city: 'Dublin', country: 'Ireland', domains: ['tcd.ie'], aliases: ['TCD'] },
  { codeSuffix: '814', name: 'National and Kapodistrian University of Athens', erasmus_code: 'G ATHINE01', city: 'Athens', country: 'Greece', domains: ['uoa.gr'], aliases: ['NKUA'] },
  { codeSuffix: '815', name: 'Eotvos Lorand University', erasmus_code: 'HU BUDAPES01', city: 'Budapest', country: 'Hungary', domains: ['elte.hu'], aliases: ['ELTE'] },
  { codeSuffix: '816', name: 'University of Bucharest', erasmus_code: 'RO BUCURES09', city: 'Bucharest', country: 'Romania', domains: ['unibuc.ro'], aliases: ['Universitatea din Bucuresti'] },
  { codeSuffix: '817', name: 'Masaryk University', erasmus_code: 'CZ BRNO05', city: 'Brno', country: 'Czechia', domains: ['muni.cz', 'mail.muni.cz'], aliases: ['MUNI'] },
  { codeSuffix: '818', name: 'University of Graz', erasmus_code: 'A GRAZ01', city: 'Graz', country: 'Austria', domains: ['uni-graz.at'], aliases: ['Karl-Franzens-Universitat Graz'] },
  { codeSuffix: '819', name: 'Uppsala University', erasmus_code: 'S UPPSALA01', city: 'Uppsala', country: 'Sweden', domains: ['uu.se', 'student.uu.se'], aliases: ['Uppsala universitet'] },
  { codeSuffix: '820', name: 'Stockholm University', erasmus_code: 'S STOCKHO01', city: 'Stockholm', country: 'Sweden', domains: ['su.se'], aliases: ['Stockholms universitet'] },
  { codeSuffix: '821', name: 'Technical University of Denmark', erasmus_code: 'DK LYNGBY01', city: 'Kongens Lyngby', country: 'Denmark', domains: ['dtu.dk', 'student.dtu.dk'], aliases: ['DTU'] },
  { codeSuffix: '822', name: 'University of Oslo', erasmus_code: 'N OSLO01', city: 'Oslo', country: 'Norway', domains: ['uio.no', 'student.uio.no'], aliases: ['UiO'] },
  { codeSuffix: '823', name: 'University College Dublin', erasmus_code: 'IRL DUBLIN02', city: 'Dublin', country: 'Ireland', domains: ['ucd.ie', 'ucdconnect.ie'], aliases: ['UCD'] },
  { codeSuffix: '824', name: 'Aristotle University of Thessaloniki', erasmus_code: 'G THESSAL01', city: 'Thessaloniki', country: 'Greece', domains: ['auth.gr'], aliases: ['AUTh'] },
  { codeSuffix: '825', name: 'Budapest University of Technology and Economics', erasmus_code: 'HU BUDAPES02', city: 'Budapest', country: 'Hungary', domains: ['bme.hu'], aliases: ['BME'] },
  { codeSuffix: '826', name: 'University of Zagreb', erasmus_code: 'HR ZAGREB01', city: 'Zagreb', country: 'Croatia', domains: ['unizg.hr'], aliases: ['Sveuciliste u Zagrebu'] },
  { codeSuffix: '827', name: 'University of Ljubljana', erasmus_code: 'SI LJUBLJA01', city: 'Ljubljana', country: 'Slovenia', domains: ['uni-lj.si'], aliases: ['Univerza v Ljubljani'] },
  { codeSuffix: '828', name: 'Vilnius University', erasmus_code: 'LT VILNIUS01', city: 'Vilnius', country: 'Lithuania', domains: ['vu.lt'], aliases: ['Vilniaus universitetas'] },
  { codeSuffix: '829', name: 'University of Tartu', erasmus_code: 'EE TARTU02', city: 'Tartu', country: 'Estonia', domains: ['ut.ee'], aliases: ['Tartu Ulikool'] },
  { codeSuffix: '830', name: 'University of Latvia', erasmus_code: 'LV RIGA01', city: 'Riga', country: 'Latvia', domains: ['lu.lv'], aliases: ['Latvijas Universitate'] },
  { codeSuffix: '831', name: 'Comenius University Bratislava', erasmus_code: 'SK BRATISL02', city: 'Bratislava', country: 'Slovakia', domains: ['uniba.sk'], aliases: ['Univerzita Komenskeho'] },
  { codeSuffix: '832', name: 'Sofia University St. Kliment Ohridski', erasmus_code: 'BG SOFIA06', city: 'Sofia', country: 'Bulgaria', domains: ['uni-sofia.bg'], aliases: ['SU Sofia'] },
];

export const UNIVERSITY_CATALOG: readonly UniversityCatalogEntry[] =
  RAW_ERASMUS_UNIVERSITIES.map((item) => ({
    id: `11111111-1111-4111-8111-111111111${item.codeSuffix}`,
    name: item.name,
    erasmus_code: item.erasmus_code,
    city: item.city,
    country: item.country,
    domain: item.domains[0] ?? '',
    domains: item.domains,
    aliases: item.aliases,
  }));

export function normalizeUniversityText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function findUniversityByDomain(
  emailOrDomain: string,
): UniversityCatalogEntry | null {
  const normalized = emailOrDomain.trim().toLowerCase();
  const domain = normalized.includes('@')
    ? (normalized.split('@')[1] ?? '')
    : normalized;
  if (domain.length === 0) {
    return null;
  }

  for (const uni of UNIVERSITY_CATALOG) {
    for (const candidateDomain of uni.domains) {
      if (
        domain === candidateDomain ||
        domain.endsWith(`.${candidateDomain}`)
      ) {
        return uni;
      }
    }
  }
  return null;
}

export function findUniversityByErasmusCode(
  rawCode: string,
): UniversityCatalogEntry | null {
  const compact = rawCode.replace(/\s+/g, '').toUpperCase();
  if (compact.length < 5) {
    return null;
  }
  return (
    UNIVERSITY_CATALOG.find(
      (uni) => uni.erasmus_code.replace(/\s+/g, '').toUpperCase() === compact,
    ) ?? null
  );
}

/**
 * Prefix + token/fuzzy search across university name, city, country,
 * Erasmus code (`PL POZNAN02`), and aliases.
 */
export function searchUniversities(
  query: string,
  limit = 20,
): readonly UniversityCatalogEntry[] {
  const trimmed = query.trim();
  if (trimmed.length === 0) {
    return UNIVERSITY_CATALOG.slice(0, limit);
  }

  const normalizedQuery = normalizeUniversityText(trimmed);
  const compactQuery = trimmed.replace(/\s+/g, '').toUpperCase();
  const queryTokens = normalizedQuery.split(' ').filter((t) => t.length > 0);

  const scored: Array<{ entry: UniversityCatalogEntry; score: number }> = [];

  for (const uni of UNIVERSITY_CATALOG) {
    const compactCode = uni.erasmus_code.replace(/\s+/g, '').toUpperCase();
    const normName = normalizeUniversityText(uni.name);
    const normCity = normalizeUniversityText(uni.city);
    const normCountry = normalizeUniversityText(uni.country);
    const normAliases = uni.aliases.map(normalizeUniversityText);

    let score = 0;

    if (compactCode === compactQuery) {
      score += 120;
    } else if (compactCode.startsWith(compactQuery)) {
      score += 95;
    } else if (compactCode.includes(compactQuery)) {
      score += 70;
    }

    if (normName.startsWith(normalizedQuery)) {
      score += 100;
    } else if (normName.includes(normalizedQuery)) {
      score += 75;
    }

    if (normCity.startsWith(normalizedQuery)) {
      score += 80;
    } else if (normCity.includes(normalizedQuery)) {
      score += 55;
    }

    if (normCountry.includes(normalizedQuery)) {
      score += 35;
    }

    for (const alias of normAliases) {
      if (alias === normalizedQuery) {
        score += 95;
      } else if (alias.startsWith(normalizedQuery)) {
        score += 70;
      } else if (alias.includes(normalizedQuery)) {
        score += 45;
      }
    }

    // Multi-token fuzzy match (e.g. "munich tech" -> Technical University of Munich)
    if (score === 0 && queryTokens.length > 1) {
      const haystack = `${normName} ${normCity} ${normCountry} ${normAliases.join(' ')}`;
      const matchedTokens = queryTokens.filter((token) =>
        haystack.includes(token),
      );
      if (matchedTokens.length === queryTokens.length) {
        score += 60;
      } else if (matchedTokens.length > 0) {
        score += matchedTokens.length * 18;
      }
    }

    if (score > 0) {
      scored.push({ entry: uni, score });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    return a.entry.name.localeCompare(b.entry.name);
  });

  return scored.slice(0, limit).map((item) => item.entry);
}
