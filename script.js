const title = document.getElementById("title");
const note = document.getElementById("note");
const addBtn = document.getElementById("addBtn");
const notesContainer = document.getElementById("notes");
const search = document.getElementById("search");
const count = document.getElementById("count");

let notes = JSON.parse(localStorage.getItem("notes")) || [];

let editIndex = null;

displayNotes();

note.addEventListener("input", () => {
    count.textContent = note.value.length + " Characters";
});

addBtn.addEventListener("click", () => {

    if(title.value.trim()==="" || note.value.trim()===""){
        alert("Please fill all fields");
        return;
    }

    const data={
        title:title.value,
        note:note.value
    };

    if(editIndex===null){
        notes.push(data);
    }else{
        notes[editIndex]=data;
        editIndex=null;
        addBtn.textContent="Add Note";
    }

    saveNotes();

    title.value="";
    note.value="";
    count.textContent="0 Characters";

    displayNotes();

});

function displayNotes(){

    notesContainer.innerHTML="";

    notes.forEach((item,index)=>{

        const div=document.createElement("div");

        div.className="note";

        div.innerHTML=`
        <h3>${item.title}</h3>
        <p>${item.note}</p>

        <div class="actions">

            <button class="edit">Edit</button>

            <button class="delete">Delete</button>

        </div>
        `;

        div.querySelector(".delete").addEventListener("click",()=>{

            notes.splice(index,1);

            saveNotes();

            displayNotes();

        });

        div.querySelector(".edit").addEventListener("click",()=>{

            title.value=item.title;
            note.value=item.note;
            count.textContent=item.note.length+" Characters";

            editIndex=index;

            addBtn.textContent="Update Note";

        });

        notesContainer.appendChild(div);

    });

}

function saveNotes(){

    localStorage.setItem("notes",JSON.stringify(notes));

}

search.addEventListener("input",()=>{

    const value=search.value.toLowerCase();

    const all=document.querySelectorAll(".note");

    all.forEach((card,index)=>{

        const text=notes[index].title.toLowerCase()+" "+notes[index].note.toLowerCase();

        if(text.includes(value)){
            card.style.display="block";
        }else{
            card.style.display="none";
        }

    });

});